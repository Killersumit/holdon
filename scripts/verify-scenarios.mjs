/**
 * Verifies the branching scenario data and its integration with the local risk
 * engine. Runs directly on Node's built-in TypeScript type stripping, so no
 * extra packages are required. Exits non-zero on any failure.
 */
import assert from 'node:assert/strict'
import {
  SCENARIOS,
  getScenarioById,
  getShuffledPublicChoices,
} from '../src/data/scenarios.ts'
import {
  BASE_RISK_SCORE,
  MAX_RISK_SCORE,
  getBand,
  scoreTurn,
} from '../src/engine/riskEngine.ts'

const failures = []
let passed = 0

function check(name, fn) {
  try {
    fn()
    passed += 1
    console.log(`ok    ${name}`)
  } catch (error) {
    failures.push({ name, error })
    console.error(`FAIL  ${name}`)
    console.error(
      String(error?.message ?? error)
        .split('\n')
        .map((line) => `      ${line}`)
        .join('\n'),
    )
  }
}

const EXPECTED_SCENARIOS = {
  'bank-freeze': {
    callerName: 'SafeHarbor Bank',
    callerNumber: '+1 (800) 555-0148',
  },
  'parcel-customs': {
    callerName: 'SwiftShip Courier',
    callerNumber: '+91 22 5000 0192',
  },
  'scholarship-fee': {
    callerName: 'Student Aid Office',
    callerNumber: '+1 (888) 555-0194',
  },
  'hostel-fee': {
    callerName: 'Campus Accounts Desk',
    callerNumber: '+91 98104-55210',
  },
}

/** Internal strategy labels that must never appear in renderable choice data. */
const LEAK_PATTERNS = [
  /\b(?:safe|hesitant|risky)\b/i,
  /\[(?:safe|hesitant|risky)\]/i,
  /(?:^|\s)[SHR](?=\s|$|[.,!?])/,
]

const METADATA_KEYS = ['exposes', 'endsSafely', 'outcomeNote', 'nextTurnId']

function hasLeak(value) {
  return LEAK_PATTERNS.some((pattern) => pattern.test(value))
}

const choiceIds = new Set()

/* -------------------------------------------------------------------------- */
/* 1. Roster + metadata                                                       */
/* -------------------------------------------------------------------------- */
check('four scenarios exist with expected caller metadata', () => {
  assert.equal(SCENARIOS.length, 4)
  assert.deepEqual(
    SCENARIOS.map((scenario) => scenario.id),
    Object.keys(EXPECTED_SCENARIOS),
  )

  for (const scenario of SCENARIOS) {
    const expected = EXPECTED_SCENARIOS[scenario.id]
    assert.equal(scenario.callerName, expected.callerName)
    assert.equal(scenario.callerNumber, expected.callerNumber)
    assert.ok(scenario.title.length > 0)
    assert.ok(scenario.summary.length > 0)
    assert.ok(Array.isArray(scenario.whatToWatchFor))
    assert.ok(scenario.whatToWatchFor.length >= 3)
    assert.equal(getScenarioById(scenario.id), scenario)
  }
})

/* -------------------------------------------------------------------------- */
/* 2. Structure, audio paths, branches, and label-leak checks                 */
/* -------------------------------------------------------------------------- */
for (const scenario of SCENARIOS) {
  check(`${scenario.id}: 4 turns, valid targets, 3 branches per turn, no label leaks`, () => {
    assert.equal(scenario.turns.length, 4)
    const turnIds = new Set(scenario.turns.map((turn) => turn.id))
    assert.equal(turnIds.size, 4, 'turn ids must be unique')
    assert.ok(turnIds.has(scenario.initialTurnId))
    assert.equal(scenario.initialTurnId, scenario.turns[0].id)

    scenario.turns.forEach((turn, index) => {
      assert.equal(turn.turnNumber, index + 1)
      assert.equal(turn.audioSrc, `/audio/${scenario.id}/turn-${turn.turnNumber}.mp3`)
      assert.ok(turn.speakerName.length > 0)
      assert.ok(turn.speakerRole.length > 0)
      assert.ok(turn.transcript.length > 0)
      assert.ok(turn.coachingTip.length > 0)
      assert.equal(turn.choices.length, 3)

      for (const choice of turn.choices) {
        assert.ok(choice.id.length > 0)
        assert.match(choice.id, /^[a-z]{2}-t[1-4]-[a-c]$/, `opaque choice id: ${choice.id}`)
        assert.ok(!choiceIds.has(choice.id), `duplicate choice id: ${choice.id}`)
        choiceIds.add(choice.id)

        assert.ok(
          choice.nextTurnId === 'end' || turnIds.has(choice.nextTurnId),
          `${choice.id} points to unknown nextTurnId: ${choice.nextTurnId}`,
        )
        assert.ok(choice.text.length > 0)
        assert.ok(choice.outcomeNote.length > 0)
        assert.ok(!hasLeak(choice.id), `internal label leaked in id: ${choice.id}`)
        assert.ok(!hasLeak(choice.text), `internal label leaked in text: ${choice.text}`)
      }

      const safeChoices = turn.choices.filter((choice) => choice.endsSafely === true)
      const riskyChoices = turn.choices.filter(
        (choice) => typeof choice.exposes === 'string' && choice.exposes.length > 0,
      )
      const hesitantChoices = turn.choices.filter(
        (choice) => choice.endsSafely !== true && !choice.exposes,
      )

      assert.equal(safeChoices.length, 1, `turn ${turn.turnNumber}: one safe choice`)
      assert.equal(riskyChoices.length, 1, `turn ${turn.turnNumber}: one risky choice`)
      assert.equal(hesitantChoices.length, 1, `turn ${turn.turnNumber}: one hesitant choice`)

      assert.equal(safeChoices[0].nextTurnId, 'end')
      assert.equal(safeChoices[0].exposes, undefined)

      assert.equal(riskyChoices[0].endsSafely, undefined)
      assert.ok(!hasLeak(riskyChoices[0].exposes))

      // Turns 1-3 advance to the next turn; turn 4 ends the call.
      const expectedNextId = index < 3 ? scenario.turns[index + 1].id : 'end'
      assert.equal(riskyChoices[0].nextTurnId, expectedNextId)
      assert.equal(hesitantChoices[0].nextTurnId, expectedNextId)
    })
  })
}

/* -------------------------------------------------------------------------- */
/* 3. Required plot beats and speaker switch                                  */
/* -------------------------------------------------------------------------- */
check('parcel-customs switches to Officer Khan on Turn 3', () => {
  const parcel = getScenarioById('parcel-customs')
  assert.equal(parcel.turns[0].speakerName, 'SwiftShip Desk')
  assert.equal(parcel.turns[1].speakerName, 'SwiftShip Desk')
  assert.equal(parcel.turns[2].speakerName, 'Officer Khan')
  assert.equal(parcel.turns[2].speakerRole, 'Customs enforcement desk')
  assert.equal(parcel.turns[3].speakerName, 'Officer Khan')
})

check('scenario transcripts hit the required plot beats', () => {
  const bank = getScenarioById('bank-freeze')
  assert.match(bank.turns[0].transcript, /fraud department/i)
  assert.match(bank.turns[1].transcript, /within 10 minutes/i)
  assert.match(bank.turns[2].transcript, /do not hang up/i)
  assert.match(bank.turns[2].transcript, /confidential/i)
  assert.match(bank.turns[3].transcript, /6-digit code/i)
  assert.match(bank.turns[3].transcript, /pin/i)

  const parcel = getScenarioById('parcel-customs')
  assert.match(parcel.turns[0].transcript, /held at customs/i)
  assert.match(parcel.turns[2].transcript, /officer khan/i)
  assert.match(parcel.turns[2].transcript, /stay on the line/i)
  assert.match(parcel.turns[2].transcript, /confidential/i)
  assert.match(parcel.turns[3].transcript, /aadhaar/i)
  assert.match(parcel.turns[3].transcript, /upi/i)
  assert.match(parcel.turns[3].transcript, /clearance fee/i)

  const scholarship = getScenarioById('scholarship-fee')
  assert.match(scholarship.turns[0].transcript, /student aid office/i)
  assert.match(scholarship.turns[1].transcript, /supervisor/i)
  assert.match(scholarship.turns[1].transcript, /final notice/i)
  assert.match(scholarship.turns[2].transcript, /remain on this call/i)
  assert.match(scholarship.turns[3].transcript, /refundable processing fee/i)
  assert.match(scholarship.turns[3].transcript, /card number/i)

  const hostel = getScenarioById('hostel-fee')
  assert.match(hostel.turns[0].transcript, /campus accounts desk/i)
  assert.match(hostel.turns[0].transcript, /hostel/i)
  assert.match(hostel.turns[1].transcript, /admit card/i)
  assert.match(hostel.turns[1].transcript, /hall ticket/i)
  assert.match(hostel.turns[2].transcript, /upi pin/i)
  assert.match(hostel.turns[2].transcript, /otp/i)
  assert.match(hostel.turns[3].transcript, /phone bilkul mat kaatna/i)
  assert.match(hostel.turns[3].transcript, /warden/i)
})

/* -------------------------------------------------------------------------- */
/* 4. getShuffledPublicChoices: strict projection + Fisher-Yates              */
/* -------------------------------------------------------------------------- */
for (const scenario of SCENARIOS) {
  check(`${scenario.id}: getShuffledPublicChoices returns only { id, text }`, () => {
    for (const turn of scenario.turns) {
      const before = JSON.stringify(turn.choices)
      const exposedStrings = turn.choices
        .map((choice) => choice.exposes)
        .filter((value) => typeof value === 'string')

      // Deterministic Fisher-Yates reference with random() always returning 0.
      const expected = turn.choices.map((choice) => ({
        id: choice.id,
        text: choice.text,
      }))
      for (let i = expected.length - 1; i > 0; i -= 1) {
        const j = 0
        const swap = expected[i]
        expected[i] = expected[j]
        expected[j] = swap
      }
      assert.deepEqual(getShuffledPublicChoices(turn, () => 0), expected)

      for (let run = 0; run < 10; run += 1) {
        const choices = getShuffledPublicChoices(turn)
        assert.equal(choices.length, turn.choices.length)
        assert.deepEqual(
          choices.map((choice) => choice.id).sort(),
          turn.choices.map((choice) => choice.id).sort(),
        )

        for (const choice of choices) {
          assert.deepEqual(Object.keys(choice).sort(), ['id', 'text'])
          assert.equal(typeof choice.id, 'string')
          assert.equal(typeof choice.text, 'string')
          assert.ok(!hasLeak(choice.id))
          assert.ok(!hasLeak(choice.text))
          for (const key of METADATA_KEYS) {
            assert.ok(!(key in choice), `public choice must not include ${key}`)
          }
        }

        const serialized = JSON.stringify(choices)
        for (const key of METADATA_KEYS) {
          assert.ok(!serialized.includes(key), `public payload leaked ${key}`)
        }
        for (const exposed of exposedStrings) {
          assert.ok(!serialized.includes(exposed), `public payload leaked exposure: ${exposed}`)
        }
      }

      assert.equal(JSON.stringify(turn.choices), before, 'getShuffledPublicChoices must not mutate choices')
    }
  })
}

/* -------------------------------------------------------------------------- */
/* 5. Cumulative engine scoring: Low/Caution → High, expected turn progression without skipped beats */
/* -------------------------------------------------------------------------- */
const trajectories = {}

for (const scenario of SCENARIOS) {
  check(`${scenario.id}: cumulative scoreTurn climbs from Low/Caution to High`, () => {
    let score = BASE_RISK_SCORE
    let seenTags = []
    let previousConceptIds = []
    const steps = []

    for (const turn of scenario.turns) {
      const result = scoreTurn(turn.transcript, score, seenTags, {
        previousConceptIds,
      })

      assert.equal(result.safeIgnored, false, `turn ${turn.turnNumber} must not be masked as safe`)
      assert.ok(result.matches.length > 0, `turn ${turn.turnNumber} must match a tactic`)
      assert.ok(result.delta > 0, `turn ${turn.turnNumber} must increase the score`)
      assert.equal(
        result.score,
        Math.min(MAX_RISK_SCORE, Math.max(BASE_RISK_SCORE, score + result.delta)),
      )
      assert.equal(result.band, getBand(result.score))
      assert.ok(result.score >= score, 'score must not decrease')

      result.matches.forEach((match, matchIndex) => {
        assert.equal(match.phrase, turn.transcript.slice(match.start, match.end))
        if (matchIndex > 0) {
          assert.ok(result.matches[matchIndex - 1].end <= match.start, 'matches must not overlap')
        }
      })

      score = result.score
      seenTags = result.nextSeenTags
      previousConceptIds = result.nextConceptIds ?? []
      steps.push({
        turn: turn.turnNumber,
        score: result.score,
        band: result.band,
        delta: result.delta,
        tags: [...new Set(result.matches.map((match) => match.tag))],
      })
    }

    assert.ok(steps[0].score < 65, 'turn 1 must be Low or Caution')
    assert.ok(['Low', 'Caution'].includes(steps[0].band))
    assert.ok(
      steps[2].band === 'High' || steps[3].band === 'High',
      'must reach High by turn 3 or 4',
    )
    assert.equal(steps[3].band, 'High')
    assert.ok(steps[3].score >= 65, 'final score must be at least 65')
    assert.equal(score, steps[3].score)
    assert.ok(seenTags.length === 4, 'all four tactic tags should be observed across the call')

    trajectories[scenario.id] = steps
  })
}

/* -------------------------------------------------------------------------- */

console.log('\nScenario score trajectories (cumulative, clamped 5-99):')
for (const [scenarioId, steps] of Object.entries(trajectories)) {
  const chain = steps
    .map((step) => `${step.score} ${step.band} (+${step.delta})`)
    .join(' -> ')
  console.log(`  ${scenarioId.padEnd(16)} ${BASE_RISK_SCORE} -> ${chain}`)
}

if (failures.length > 0) {
  console.error(`\n${failures.length} scenario check(s) failed:`)
  for (const { name } of failures) console.error(`- ${name}`)
  process.exit(1)
}

console.log(`\nVerified ${passed} scenario checks.`)
process.exit(0)
