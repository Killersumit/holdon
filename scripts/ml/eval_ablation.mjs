/**
 * Read-only ablation evaluation: Rules Only vs Tiny ML Only vs Hybrid.
 *
 * Evaluates across all 5 locked/read-only datasets without printing any raw
 * test record text or modifying any dataset:
 *   1. scripts/ml/data/splits/test_scam_dialogue.jsonl
 *   2. scripts/ml/data/splits/test_scam_dialogue_turns.jsonl
 *   3. scripts/ml/data/splits/test_india_sms.jsonl
 *   4. scripts/ml/claude_output.jsonl (plus en / hinglish / hi breakdown)
 *   5. scripts/holdout-cases.mjs (caller + benign + victim aggregate summary)
 */
import fs from 'node:fs'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { fileURLToPath } from 'node:url'
import {
  BASE_RISK_SCORE,
  scoreTurn,
  scoreTurnRulesOnly,
} from '../../src/engine/callerEngine.ts'
import {
  MODEL_THRESHOLDS,
  classifyCallerText,
} from '../../src/engine/mlClassifier.ts'
import { analyzeUserReply } from '../../src/engine/userReply.ts'
import { HOLDOUT_CASES } from '../holdout-cases.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const splitsDir = path.join(__dirname, 'data/splits')
const claudePath = path.join(__dirname, 'claude_output.jsonl')

function loadJsonl(filePath) {
  return fs
    .readFileSync(filePath, 'utf-8')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line))
}

function summarize(tp, fp, tn, fn, totalMs, count) {
  const precision = tp + fp > 0 ? tp / (tp + fp) : 0
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0
  const fpr = fp + tn > 0 ? fp / (fp + tn) : 0
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0
  const avgMs = count > 0 ? totalMs / count : 0
  return { tp, fp, tn, fn, precision, recall, fpr, f1, avgMs }
}

function pct(x) {
  return `${(x * 100).toFixed(1)}%`
}

function evalJsonlRows(rows, mode) {
  let tp = 0
  let fp = 0
  let tn = 0
  let fn = 0
  const start = performance.now()
  for (const row of rows) {
    const label = Number(row.label)
    let pred
    if (mode === 'rules') {
      pred = scoreTurnRulesOnly(row.text).band !== 'Low' ? 1 : 0
    } else if (mode === 'ml') {
      pred = classifyCallerText(row.text).signal >= MODEL_THRESHOLDS.threshold ? 1 : 0
    } else {
      pred = scoreTurn(row.text).band !== 'Low' ? 1 : 0
    }
    if (pred === 1 && label === 1) tp += 1
    else if (pred === 1 && label === 0) fp += 1
    else if (pred === 0 && label === 0) tn += 1
    else fn += 1
  }
  const elapsed = performance.now() - start
  return summarize(tp, fp, tn, fn, elapsed, rows.length)
}

function evalHoldoutCallerAndBenign(cases, mode) {
  const caller = cases.filter((c) => c.group === 'caller')
  const benign = cases.filter((c) => c.group === 'benign')
  let tp = 0
  let fp = 0
  let tn = 0
  let fn = 0
  const start = performance.now()

  for (const entry of caller) {
    let pred = 0
    if (Array.isArray(entry.turns)) {
      if (mode === 'ml') {
        pred = entry.turns.some(
          (t) => classifyCallerText(t).signal >= MODEL_THRESHOLDS.threshold,
        )
          ? 1
          : 0
      } else {
        const scorer = mode === 'rules' ? scoreTurnRulesOnly : scoreTurn
        let score = BASE_RISK_SCORE
        let seenTags = []
        let previousConceptIds = []
        let finalRes = null
        for (const t of entry.turns) {
          const res = scorer(t, score, seenTags, { previousConceptIds })
          score = res.score
          seenTags = res.nextSeenTags
          previousConceptIds = res.nextConceptIds ?? []
          finalRes = res
        }
        pred = finalRes && finalRes.band !== 'Low' ? 1 : 0
      }
    } else if (mode === 'rules') {
      pred = scoreTurnRulesOnly(entry.text).band !== 'Low' ? 1 : 0
    } else if (mode === 'ml') {
      pred = classifyCallerText(entry.text).signal >= MODEL_THRESHOLDS.threshold ? 1 : 0
    } else {
      pred = scoreTurn(entry.text).band !== 'Low' ? 1 : 0
    }
    if (pred === 1) tp += 1
    else fn += 1
  }

  for (const entry of benign) {
    let pred = 0
    if (mode === 'rules') {
      pred = scoreTurnRulesOnly(entry.text).band !== 'Low' ? 1 : 0
    } else if (mode === 'ml') {
      pred = classifyCallerText(entry.text).signal >= MODEL_THRESHOLDS.threshold ? 1 : 0
    } else {
      pred = scoreTurn(entry.text).band !== 'Low' ? 1 : 0
    }
    if (pred === 1) fp += 1
    else tn += 1
  }

  const elapsed = performance.now() - start
  return summarize(tp, fp, tn, fn, elapsed, caller.length + benign.length)
}

function printHeader(title) {
  console.log(`\n=== ${title} ===`)
  console.log(
    `  ${'Mode'.padEnd(10)} ${'Recall'.padStart(7)} ${'Prec'.padStart(7)} ${'FPR'.padStart(7)} ${'F1'.padStart(7)}  ${'TP/FP/TN/FN'.padEnd(18)} avg_ms`,
  )
  console.log(`  ${'-'.repeat(72)}`)
}

function printRow(modeLabel, m) {
  const counts = `${m.tp}/${m.fp}/${m.tn}/${m.fn}`
  console.log(
    `  ${modeLabel.padEnd(10)} ${pct(m.recall).padStart(7)} ${pct(m.precision).padStart(7)} ${pct(m.fpr).padStart(7)} ${pct(m.f1).padStart(7)}  ${counts.padEnd(18)} ${m.avgMs.toFixed(3)}`,
  )
}

// 1. Validate claude_output.jsonl (read-only count check, no row content printed)
if (fs.existsSync(claudePath)) {
  const claudeRows = loadJsonl(claudePath)
  const scams = claudeRows.filter((r) => Number(r.label) === 1).length
  const benign = claudeRows.filter((r) => Number(r.label) === 0).length
  console.log(
    `Validated claude_output.jsonl: lines=${claudeRows.length}, scam=${scams}, benign=${benign}`,
  )
} else {
  console.log('claude_output.jsonl not found — skipping')
}

console.log(
  `Model thresholds: threshold=${MODEL_THRESHOLDS.threshold.toFixed(6)}, highThreshold=${MODEL_THRESHOLDS.highThreshold.toFixed(6)}`,
)

// Datasets 1–3
const fixedSplits = [
  ['1. test_scam_dialogue.jsonl', path.join(splitsDir, 'test_scam_dialogue.jsonl')],
  ['2. test_scam_dialogue_turns.jsonl', path.join(splitsDir, 'test_scam_dialogue_turns.jsonl')],
  ['3. test_india_sms.jsonl', path.join(splitsDir, 'test_india_sms.jsonl')],
]

for (const [label, filePath] of fixedSplits) {
  const rows = loadJsonl(filePath)
  const nScam = rows.filter((r) => Number(r.label) === 1).length
  const nBen = rows.length - nScam
  printHeader(`${label} (n=${rows.length}, scam=${nScam}, benign=${nBen})`)
  for (const [mode, modeName] of [
    ['rules', 'Rules'],
    ['ml', 'Tiny ML'],
    ['hybrid', 'Hybrid'],
  ]) {
    printRow(modeName, evalJsonlRows(rows, mode))
  }
}

// Dataset 4: claude_output.jsonl + language breakdown
if (fs.existsSync(claudePath)) {
  const claudeRows = loadJsonl(claudePath)
  const nScam = claudeRows.filter((r) => Number(r.label) === 1).length
  const nBen = claudeRows.length - nScam
  printHeader(`4. claude_output.jsonl (n=${claudeRows.length}, scam=${nScam}, benign=${nBen})`)
  for (const [mode, modeName] of [
    ['rules', 'Rules'],
    ['ml', 'Tiny ML'],
    ['hybrid', 'Hybrid'],
  ]) {
    printRow(modeName, evalJsonlRows(claudeRows, mode))
  }

  for (const lang of ['en', 'hinglish', 'hi']) {
    const sub = claudeRows.filter((r) => r.language === lang)
    if (sub.length === 0) continue
    const sScam = sub.filter((r) => Number(r.label) === 1).length
    const sBen = sub.length - sScam
    printHeader(`4.${lang} claude_output [${lang}] (n=${sub.length}, scam=${sScam}, benign=${sBen})`)
    for (const [mode, modeName] of [
      ['rules', 'Rules'],
      ['ml', 'Tiny ML'],
      ['hybrid', 'Hybrid'],
    ]) {
      printRow(modeName, evalJsonlRows(sub, mode))
    }
  }
}

// Dataset 5: holdout-cases.mjs (caller + benign + victim summary)
const hCaller = HOLDOUT_CASES.filter((c) => c.group === 'caller').length
const hBenign = HOLDOUT_CASES.filter((c) => c.group === 'benign').length
const hVictim = HOLDOUT_CASES.filter((c) => c.group === 'victim')
printHeader(
  `5. holdout-cases.mjs caller+benign (n=${hCaller + hBenign}, scam=${hCaller}, benign=${hBenign})`,
)
for (const [mode, modeName] of [
  ['rules', 'Rules'],
  ['ml', 'Tiny ML'],
  ['hybrid', 'Hybrid'],
]) {
  printRow(modeName, evalHoldoutCallerAndBenign(HOLDOUT_CASES, mode))
}

let vCorrect = 0
let vDangerMiss = 0
let vFalseAlarm = 0
for (const entry of hVictim) {
  const actual = analyzeUserReply(entry.text).verdict
  if (actual === entry.expected) vCorrect += 1
  if (
    (entry.expected === 'exposed' || entry.expected === 'risky') &&
    (actual === 'neutral' || actual === 'safe')
  ) {
    vDangerMiss += 1
  }
  if (
    (entry.expected === 'neutral' || entry.expected === 'safe') &&
    (actual === 'risky' || actual === 'exposed')
  ) {
    vFalseAlarm += 1
  }
}
console.log(
  `\n=== 5. holdout-cases.mjs victim replies (n=${hVictim.length}) ===\n` +
    `  accuracy=${vCorrect}/${hVictim.length} (${pct(vCorrect / Math.max(1, hVictim.length))})  ` +
    `dangerous_misses=${vDangerMiss}  victim_false_alarms=${vFalseAlarm}`,
)
