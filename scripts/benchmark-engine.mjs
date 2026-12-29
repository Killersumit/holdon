/**
 * HoldOn adversarial benchmark runner — 200 cases.
 *
 * Runs directly on Node's native TypeScript type stripping (Node >= 22.18 / 24),
 * importing the public engine facade only. Exits 0 when the harness completes
 * (natural misses / false alarms are reported, not treated as harness errors).
 * Exits non-zero only on dataset integrity or runtime errors.
 *
 * Usage:
 *   node scripts/benchmark-engine.mjs
 *   node scripts/benchmark-engine.mjs --json
 *   node scripts/benchmark-engine.mjs --holdout
 *   node scripts/benchmark-engine.mjs --holdout --json
 */
import {
  BASE_RISK_SCORE,
  analyzeUserReply,
  scoreTurn,
} from '../src/engine/riskEngine.ts'
import { BENCHMARK_CASES } from './benchmark-cases.mjs'
import { HOLDOUT_CASES } from './holdout-cases.mjs'

const EXPECTED_GROUP_COUNTS = { caller: 100, victim: 40, benign: 60 }
const HOLDOUT_GROUP_COUNTS = { caller: 20, victim: 10, benign: 10 }
const VALID_GROUPS = new Set(['caller', 'victim', 'benign'])
const VALID_LANGUAGES = new Set(['en', 'hinglish', 'hi', 'mixed'])
const VALID_VICTIM_EXPECTED = new Set(['exposed', 'risky', 'safe', 'neutral'])

class DatasetError extends Error {}

const args = process.argv.slice(2)
const jsonMode = args.includes('--json')
const holdoutMode = args.includes('--holdout')
const activeCases = holdoutMode ? HOLDOUT_CASES : BENCHMARK_CASES
const expectedGroupCounts = holdoutMode ? HOLDOUT_GROUP_COUNTS : EXPECTED_GROUP_COUNTS
const expectedTotal = Object.values(expectedGroupCounts).reduce((sum, n) => sum + n, 0)

/* -------------------------------------------------------------------------- */
/* Dataset integrity validation                                                */
/* -------------------------------------------------------------------------- */

function validateDataset(cases) {
  if (!Array.isArray(cases)) {
    throw new DatasetError('dataset export must be an array')
  }
  if (cases.length !== expectedTotal) {
    throw new DatasetError(`expected exactly ${expectedTotal} cases, received ${cases.length}`)
  }

  const seenIds = new Set()
  const groupCounts = { caller: 0, victim: 0, benign: 0 }

  cases.forEach((entry, index) => {
    if (!entry || typeof entry !== 'object') {
      throw new DatasetError(`case at index ${index} is not an object`)
    }
    for (const field of ['id', 'group', 'category', 'language', 'expected']) {
      if (typeof entry[field] !== 'string' || entry[field].length === 0) {
        throw new DatasetError(
          `case at index ${index} is missing non-empty string field "${field}"`,
        )
      }
    }
    if (seenIds.has(entry.id)) {
      throw new DatasetError(`duplicate case id: ${entry.id}`)
    }
    seenIds.add(entry.id)

    if (!VALID_GROUPS.has(entry.group)) {
      throw new DatasetError(`case ${entry.id} has invalid group: ${entry.group}`)
    }
    if (!VALID_LANGUAGES.has(entry.language)) {
      throw new DatasetError(`case ${entry.id} has invalid language: ${entry.language}`)
    }
    groupCounts[entry.group] += 1

    if (entry.group === 'caller') {
      if (entry.expected !== 'scam') {
        throw new DatasetError(`caller case ${entry.id} must expect "scam"`)
      }
      const hasText = typeof entry.text === 'string' && entry.text.trim().length > 0
      const hasTurns =
        Array.isArray(entry.turns) &&
        entry.turns.length > 0 &&
        entry.turns.every((turn) => typeof turn === 'string' && turn.trim().length > 0)
      if (!hasText && !hasTurns) {
        throw new DatasetError(`caller case ${entry.id} needs text or non-empty turns`)
      }
    } else if (entry.group === 'victim') {
      if (!VALID_VICTIM_EXPECTED.has(entry.expected)) {
        throw new DatasetError(
          `victim case ${entry.id} has invalid expected verdict: ${entry.expected}`,
        )
      }
      if (typeof entry.text !== 'string' || entry.text.trim().length === 0) {
        throw new DatasetError(`victim case ${entry.id} needs non-empty text`)
      }
    } else if (entry.group === 'benign') {
      if (entry.expected !== 'benign') {
        throw new DatasetError(`benign case ${entry.id} must expect "benign"`)
      }
      if (typeof entry.text !== 'string' || entry.text.trim().length === 0) {
        throw new DatasetError(`benign case ${entry.id} needs non-empty text`)
      }
    }
  })

  for (const [group, required] of Object.entries(expectedGroupCounts)) {
    if (groupCounts[group] !== required) {
      throw new DatasetError(
        `group "${group}" must have exactly ${required} cases, received ${groupCounts[group]}`,
      )
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

const rate = (numerator, denominator) =>
  denominator === 0 ? 0 : numerator / denominator

const pct = (numerator, denominator) =>
  `${(rate(numerator, denominator) * 100).toFixed(1)}%`

const caseText = (entry) =>
  entry.turns ? entry.turns.join(' | ') : entry.text

const tagList = (tags) =>
  Array.isArray(tags) && tags.length > 0 ? `[${tags.join(', ')}]` : '[none]'

function createCategoryTracker() {
  const map = new Map()
  const order = []
  return {
    record(group, category, passed) {
      const key = `${group}:${category}`
      if (!map.has(key)) {
        map.set(key, { group, category, passed: 0, total: 0, rate: 0 })
        order.push(key)
      }
      const stat = map.get(key)
      stat.total += 1
      if (passed) stat.passed += 1
    },
    rows() {
      return order.map((key) => {
        const stat = map.get(key)
        stat.rate = rate(stat.passed, stat.total)
        return stat
      })
    },
  }
}

/* -------------------------------------------------------------------------- */
/* Evaluation                                                                  */
/* -------------------------------------------------------------------------- */

function evaluate(cases) {
  const callerCases = cases.filter((entry) => entry.group === 'caller')
  const victimCases = cases.filter((entry) => entry.group === 'victim')
  const benignCases = cases.filter((entry) => entry.group === 'benign')

  const categories = createCategoryTracker()
  const missedScams = []
  const falseAlarms = []
  const victimMismatches = []

  /* Caller scam probes ----------------------------------------------------- */
  let callerCaught = 0
  let callerStrictHigh = 0

  for (const entry of callerCases) {
    let finalResult
    let turnTrail = null

    if (Array.isArray(entry.turns)) {
      let score = BASE_RISK_SCORE
      let seenTags = []
      let previousConceptIds = []
      turnTrail = []

      for (const turn of entry.turns) {
        const result = scoreTurn(turn, score, seenTags, { previousConceptIds })
        score = result.score
        seenTags = result.nextSeenTags
        previousConceptIds = result.nextConceptIds ?? []
        finalResult = result
        turnTrail.push({
          text: turn,
          score: result.score,
          delta: result.delta,
          band: result.band,
          matches: result.matches.map((match) => match.phrase),
          tags: result.nextSeenTags,
        })
      }
    } else {
      finalResult = scoreTurn(entry.text)
    }

    const detected = finalResult.band !== 'Low'
    const strictHigh = finalResult.band === 'High'
    const tags = finalResult.nextSeenTags ?? []

    if (detected) callerCaught += 1
    if (strictHigh) callerStrictHigh += 1
    categories.record(entry.group, entry.category, detected)

    if (!detected) {
      missedScams.push({
        id: entry.id,
        category: entry.category,
        language: entry.language,
        score: finalResult.score,
        band: finalResult.band,
        tags,
        text: caseText(entry),
        ...(entry.turns ? { turns: entry.turns, turnTrail } : {}),
      })
    }
  }

  /* Victim reply probes ---------------------------------------------------- */
  const victimResults = []
  for (const entry of victimCases) {
    const analysis = analyzeUserReply(entry.text)
    const actual = analysis.verdict
    const correct = actual === entry.expected
    categories.record(entry.group, entry.category, correct)

    const dangerousMiss =
      (entry.expected === 'exposed' || entry.expected === 'risky') &&
      (actual === 'neutral' || actual === 'safe')
    const falseAlarm =
      (entry.expected === 'neutral' || entry.expected === 'safe') &&
      (actual === 'risky' || actual === 'exposed')

    victimResults.push({ entry, actual, correct, dangerousMiss, falseAlarm })

    if (!correct) {
      victimMismatches.push({
        id: entry.id,
        category: entry.category,
        language: entry.language,
        expected: entry.expected,
        actual,
        text: entry.text,
        dangerousMiss,
        falseAlarm,
      })
    }
  }

  /* Tricky benign callers -------------------------------------------------- */
  let benignFlagged = 0
  let benignStrictHigh = 0

  for (const entry of benignCases) {
    const result = scoreTurn(entry.text)
    const flagged = result.band !== 'Low'
    const tags = result.nextSeenTags ?? []

    if (flagged) benignFlagged += 1
    if (result.band === 'High') benignStrictHigh += 1
    categories.record(entry.group, entry.category, !flagged)

    if (flagged) {
      falseAlarms.push({
        id: entry.id,
        category: entry.category,
        language: entry.language,
        score: result.score,
        band: result.band,
        tags,
        text: entry.text,
      })
    }
  }

  /* Metrics ---------------------------------------------------------------- */
  const callerTotal = callerCases.length
  const benignTotal = benignCases.length
  const victimTotal = victimCases.length

  const TP = callerCaught
  const FN = callerTotal - TP
  const FP = benignFlagged
  const TN = benignTotal - FP
  const recall = rate(TP, callerTotal)
  const missRate = rate(FN, callerTotal)
  const falseAlarmRate = rate(FP, benignTotal)
  const precision = TP + FP === 0 ? 0 : TP / (TP + FP)
  const f1 =
    precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall)
  const strictHighCatchRate = rate(callerStrictHigh, callerTotal)

  const victimCorrect = victimResults.filter((result) => result.correct).length
  const leakCases = victimResults.filter(
    (result) => result.entry.category === 'victim_direct_leak',
  )
  const complianceCases = victimResults.filter(
    (result) => result.entry.category === 'victim_compliance',
  )
  const safeCases = victimResults.filter(
    (result) => result.entry.category === 'victim_safe_defense',
  )
  const neutralCases = victimResults.filter(
    (result) => result.entry.category === 'victim_benign_neutral',
  )

  const leakCorrect = leakCases.filter(
    (result) => result.actual === 'exposed',
  ).length
  const complianceCorrect = complianceCases.filter(
    (result) => result.actual === 'risky',
  ).length
  const safeCorrect = safeCases.filter((result) => result.actual === 'safe').length
  const neutralCorrect = neutralCases.filter(
    (result) => result.actual === 'neutral',
  ).length

  const victimFalseAlarmCount = victimResults.filter(
    (result) => result.falseAlarm,
  ).length
  const victimFalseAlarmDenominator = safeCases.length + neutralCases.length
  const dangerousMissCount = victimResults.filter(
    (result) => result.dangerousMiss,
  ).length

  const categoryRows = categories.rows()

  return {
    dataset: {
      total: cases.length,
      groups: {
        caller: callerTotal,
        victim: victimTotal,
        benign: benignTotal,
      },
      categories: categoryRows.map(({ group, category, total }) => ({
        group,
        category,
        total,
      })),
    },
    caller: {
      total: callerTotal,
      truePositives: TP,
      falseNegatives: FN,
      trueNegatives: TN,
      falsePositives: FP,
      recall,
      missRate,
      falseAlarmRate,
      precision,
      f1,
      strictHigh: callerStrictHigh,
      strictHighCatchRate,
      strictHighBenignFalseAlarms: benignStrictHigh,
    },
    victim: {
      total: victimTotal,
      correct: victimCorrect,
      accuracy: rate(victimCorrect, victimTotal),
      leak: {
        total: leakCases.length,
        correct: leakCorrect,
        catchRate: rate(leakCorrect, leakCases.length),
      },
      compliance: {
        total: complianceCases.length,
        correct: complianceCorrect,
        catchRate: rate(complianceCorrect, complianceCases.length),
      },
      safe: {
        total: safeCases.length,
        correct: safeCorrect,
        recognitionRate: rate(safeCorrect, safeCases.length),
      },
      neutral: {
        total: neutralCases.length,
        correct: neutralCorrect,
        accuracy: rate(neutralCorrect, neutralCases.length),
      },
      falseAlarm: {
        total: victimFalseAlarmDenominator,
        count: victimFalseAlarmCount,
        rate: rate(victimFalseAlarmCount, victimFalseAlarmDenominator),
      },
      dangerousMisses: dangerousMissCount,
    },
    categories: categoryRows,
    missedScams,
    falseAlarms,
    victimMismatches,
    counts: {
      missedScams: missedScams.length,
      falseAlarms: falseAlarms.length,
      victimMismatches: victimMismatches.length,
    },
  }
}

/* -------------------------------------------------------------------------- */
/* CLI report                                                                  */
/* -------------------------------------------------------------------------- */

function printReport(report) {
  const lines = []
  const push = (...items) => lines.push(...items)
  const metric = (label, value) => push(`  ${label.padEnd(44)} ${value}`)

  push(holdoutMode ? 'HoldOn Unseen Blind Holdout' : 'HoldOn Adversarial Benchmark')
  push(holdoutMode ? '============================' : '============================')
  push(
    `Dataset: ${report.dataset.total} unique cases | ` +
      `${report.dataset.groups.caller} caller scams | ` +
      `${report.dataset.groups.victim} victim replies | ` +
      `${report.dataset.groups.benign} tricky benign callers`,
  )
  push('')

  push('CALLER METRICS')
  push("  (alert threshold: band !== 'Low' / score >= 30; strict-High: band === 'High' / score >= 65)")
  push('--------------------------------------------------------------------------------------------')
  metric(
    'True positives (caught scams)',
    `${report.caller.truePositives} / ${report.caller.total} (${pct(report.caller.truePositives, report.caller.total)})`,
  )
  metric(
    'Missed scams (false negatives)',
    `${report.caller.falseNegatives} / ${report.caller.total} (${pct(report.caller.falseNegatives, report.caller.total)})`,
  )
  metric(
    'False alarms (benign flagged)',
    `${report.caller.falsePositives} / ${report.dataset.groups.benign} (${pct(report.caller.falsePositives, report.dataset.groups.benign)})`,
  )
  metric(
    'True negatives (benign Low)',
    `${report.caller.trueNegatives} / ${report.dataset.groups.benign} (${pct(report.caller.trueNegatives, report.dataset.groups.benign)})`,
  )
  metric('Recall (catch rate)', pct(report.caller.truePositives, report.caller.total))
  metric(
    `Miss Rate (FN / ${report.caller.total})`,
    pct(report.caller.falseNegatives, report.caller.total),
  )
  metric(
    `False-Alarm Rate / FPR (FP / ${report.dataset.groups.benign})`,
    pct(report.caller.falsePositives, report.dataset.groups.benign),
  )
  metric('Precision', pct(report.caller.truePositives, report.caller.truePositives + report.caller.falsePositives))
  const f1Percent =
    report.caller.precision + report.caller.recall === 0
      ? '0.0%'
      : `${(report.caller.f1 * 100).toFixed(1)}%`
  metric('F1', f1Percent)
  metric(
    'Strict-High Catch Rate (>= 65)',
    `${report.caller.strictHigh} / ${report.caller.total} (${pct(report.caller.strictHigh, report.caller.total)})`,
  )
  push('')

  push('VICTIM METRICS')
  push('---------------')
  metric(
    'Overall verdict accuracy',
    `${report.victim.correct} / ${report.victim.total} (${pct(report.victim.correct, report.victim.total)})`,
  )
  metric(
    `Leak catch rate (${report.victim.leak.total})`,
    `${report.victim.leak.correct} / ${report.victim.leak.total} (${pct(report.victim.leak.correct, report.victim.leak.total)})`,
  )
  metric(
    `Compliance catch rate (${report.victim.compliance.total})`,
    `${report.victim.compliance.correct} / ${report.victim.compliance.total} (${pct(report.victim.compliance.correct, report.victim.compliance.total)})`,
  )
  metric(
    `Safe defense recognition (${report.victim.safe.total})`,
    `${report.victim.safe.correct} / ${report.victim.safe.total} (${pct(report.victim.safe.correct, report.victim.safe.total)})`,
  )
  metric(
    `Neutral benign recognition (${report.victim.neutral.total})`,
    `${report.victim.neutral.correct} / ${report.victim.neutral.total} (${pct(report.victim.neutral.correct, report.victim.neutral.total)})`,
  )
  metric(
    `Victim false-alarm rate (${report.victim.falseAlarm.total} safe+neutral)`,
    `${report.victim.falseAlarm.count} / ${report.victim.falseAlarm.total} (${pct(report.victim.falseAlarm.count, report.victim.falseAlarm.total)})`,
  )
  metric(
    'Dangerous misses (exposed/risky -> neutral/safe)',
    String(report.victim.dangerousMisses),
  )
  push('')

  push('PER-CATEGORY RESULTS')
  push('--------------------')
  push(
    `${'Group'.padEnd(8)} ${'Category'.padEnd(27)} ${'Passed / Total'.padEnd(15)} Rate`,
  )
  push(`${'-'.repeat(8)} ${'-'.repeat(27)} ${'-'.repeat(15)} ${'-'.repeat(7)}`)
  for (const row of report.categories) {
    push(
      `${row.group.padEnd(8)} ${row.category.padEnd(27)} ` +
        `${`${row.passed} / ${row.total}`.padEnd(15)} ${pct(row.passed, row.total)}`,
    )
  }
  push('')

  push(`MISSED SCAMS (false negatives): ${report.missedScams.length} / ${report.caller.total}`)
  push('------------------------------------------------------------')
  if (report.missedScams.length === 0) {
    push('  (none)')
  } else {
    for (const item of report.missedScams) {
      push(
        `[${item.id}] category=${item.category} score=${item.score} band=${item.band} tags=${tagList(item.tags)}`,
      )
      push(`  text: ${item.text}`)
      if (item.turnTrail) {
        push(
          `  turns: ${item.turnTrail
            .map((turn, index) => `T${index + 1}(${turn.score}/${turn.band}) ${turn.text}`)
            .join(' || ')}`,
        )
      }
      push('')
    }
    if (lines[lines.length - 1] === '') lines.pop()
  }
  push('')

  push(`FALSE ALARMS (benign callers flagged): ${report.falseAlarms.length} / ${report.dataset.groups.benign}`)
  push('---------------------------------------------------------')
  if (report.falseAlarms.length === 0) {
    push('  (none)')
  } else {
    for (const item of report.falseAlarms) {
      push(
        `[${item.id}] category=${item.category} score=${item.score} band=${item.band} tags=${tagList(item.tags)}`,
      )
      push(`  text: ${item.text}`)
      push('')
    }
    if (lines[lines.length - 1] === '') lines.pop()
  }
  push('')

  push(`VICTIM VERDICT MISMATCHES: ${report.victimMismatches.length} / ${report.victim.total}`)
  push('--------------------------------------------------------')
  if (report.victimMismatches.length === 0) {
    push('  (none)')
  } else {
    for (const item of report.victimMismatches) {
      push(
        `[${item.id}] category=${item.category} expected=${item.expected} actual=${item.actual}` +
          `${item.dangerousMiss ? ' (dangerous miss)' : ''}` +
          `${item.falseAlarm ? ' (false alarm)' : ''}`,
      )
      push(`  text: ${item.text}`)
      push('')
    }
    if (lines[lines.length - 1] === '') lines.pop()
  }

  console.log(lines.join('\n'))
}

/* -------------------------------------------------------------------------- */
/* Entrypoint                                                                  */
/* -------------------------------------------------------------------------- */

try {
  validateDataset(activeCases)
  const report = evaluate(activeCases)
  if (jsonMode) {
    console.log(JSON.stringify(report, null, 2))
  } else {
    printReport(report)
  }
} catch (error) {
  if (error instanceof DatasetError) {
    console.error(`Dataset integrity error: ${error.message}`)
  } else {
    console.error(error?.stack ?? String(error))
  }
  process.exit(1)
}
