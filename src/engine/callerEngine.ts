/**
 * Compositional caller-turn scoring engine.
 *
 * Two layers:
 *   A. Length-preserving normalization + safe-clause masking.
 *   B. Legacy tactic rules + compositional concept signals, merged into ONE
 *      per-turn tactic budget (each tag scores at most once per turn).
 *
 * Synergy bonuses only fire on genuine multi-concept patterns and are skipped
 * when the canonical tag score for the turn is already High (>= 65).
 */

import type {
  ConceptId,
  ConceptSignal,
  EngineContext,
  HighlightSegment,
  LanguageTag,
  RiskBand,
  SignalMatch,
  TacticTag,
  TurnScoreResult,
} from './types.ts'
import {
  detectLanguage,
  maskCallerSafeClauses,
  normalizeForMatching,
} from './normalize.ts'
import {
  extractConcepts,
  isLegacyMatchSuppressed,
} from './concepts.ts'
import type { EngineConceptSignal } from './concepts.ts'
import { classifyCallerText } from './mlClassifier.ts'

export const BASE_RISK_SCORE = 5
export const MAX_RISK_SCORE = 99

const TAG_WEIGHT: Record<TacticTag, number> = {
  Authority: 10,
  Urgency: 15,
  Isolation: 20,
  'Info harvesting': 30,
}

const TAG_PRIORITY: Record<TacticTag, number> = {
  'Info harvesting': 4,
  Isolation: 3,
  Urgency: 2,
  Authority: 1,
}

const REPEAT_PENALTY = 5

export function getBand(score: number): RiskBand {
  if (score < 30) return 'Low'
  if (score < 65) return 'Caution'
  return 'High'
}

/* -------------------------------------------------------------------------- */
/* Legacy tactic rules (weights and spans preserved)                          */
/* -------------------------------------------------------------------------- */

const YOUR = String.raw`(?:your|ur|u\s+r)`
const DIGITS = String.raw`\d(?:\s*-\s*|\s+)?digits?`
const RECEIVED = String.raw`rec(?:e|ie)?ived`

const CREDENTIAL = String.raw`(?:otp|one[-\s]?time\s+(?:pass\s*code|passcode|code|password|pin)|${DIGITS}\s*(?:code|otp|pin|password)|verification\s+code|(?:confirmation|security)\s+code|upi\s+pin|pin|cvv|cvc|card\s+(?:number|no\.?)|bank\s+(?:account\s+)?details|account\s+number|ssn|social\s+security\s+number|(?:aadhaar|aadhar|adhaar)(?:\s+number)?|password)`

const ASK_VERB = String.raw`(?:give|send|tell|read|share|confirm|verify|provide|text|type|forward)`
const ASK_CLAUSE = String.raw`\b${ASK_VERB}\s+(?:(?:me|us|to\s+me|to\s+us)\s+)?(?:(?:the|a|an|that|those|these|${YOUR})\s+)?${CREDENTIAL}(?![a-z0-9])`

const PAY_CLAUSE = String.raw`\bpay\s+(?:(?:the|a|an|this|that)\s+)?(?:(?:processing|clearance|refundable|verification|customs|release|delivery|upi)\s+){0,3}fee(?:\s+(?:via|through|using|by|on)\s+(?:upi|wire(?:\s+transfer)?|gift\s+cards?|crypto(?:currency)?|bank\s+transfer))?\b`

const TRANSFER_CLAUSE = String.raw`\b(?:send|transfer|move)\s+(?:(?:the|that|some|your)\s+)?(?:money|funds|cash)\s+(?:(?:via|through|using|by|to|into|onto)\s+)?(?:(?:a|an|the|your)\s+)?(?:safe\s+account|secure\s+account|safe\s+place|upi|wire(?:\s+transfer)?|gift\s+cards?|crypto(?:currency)?(?:\s+wallet)?|bank\s+transfer|another\s+account)\b`

const REMOTE_ACCESS_CLAUSE = String.raw`\binstall\s+(?:anydesk|teamviewer|remote\s+access|(?:a\s+)?remote\s+access\s+(?:app|tool|software))\b`

type LegacyRule = {
  readonly tag: TacticTag
  readonly patterns: readonly RegExp[]
}

const LEGACY_RULES: readonly LegacyRule[] = [
  {
    tag: 'Authority',
    patterns: [
      /(?:(?:safe\s*harbor\s+)?bank\s+|safe\s*harbor\s+)?fraud\s+(?:department|desk|team|unit)\b/gi,
      /\b(?:customs|federal|police|enforcement|security)\s+(?:officer|desk|department|agent)\b/gi,
      /\bofficer\s+(?!(?:will|would|is|was|were|are|be|been|has|have|had|can|could|should|may|might|must|do|does|did|said|says|told|asked|called|flagged|confirmed|verified|claims?|from|at|with|who|to|of|and|or|the|a|an)\b)[a-z][a-z'-]*\b/gi,
      /\bstudent\s+aid\s+(?:office|enforcement)\b/gi,
      /\b(?:senior\s+)?supervisor\b/gi,
      /\bbadge\s+number\b/gi,
    ],
  },
  {
    tag: 'Urgency',
    patterns: [
      /\b(?:account|card|parcel|grant|scholarship)\s+(?:(?:will|would)\s+(?:be\s+|get\s+)?|is\s+|are\s+|gets?\s+|has\s+been\s+|have\s+been\s+)?(?:frozen|locked|blocked|cancelled|canceled|seized|suspended|expir(?:es|ing|e))\b/gi,
      /\b(?:within|in)\s+\d+\s+(?:minutes?|mins?|hours?|hrs?)\b/gi,
      /\b(?:right\s+now|immediately|final\s+notice|last\s+chance|act\s+now|before\s+it['’]?s\s+too\s+late)\b/gi,
      /\b(?:arrest|warrant|police|legal\s+action)\s+(?:today|now|issued|coming)\b/gi,
      /\barrest(?:ed)?\b/gi,
      /\burgent\b/gi,
      /\bexpires?\s+(?:in|today)\b/gi,
      /\bbefore\s+we\s+lock\b/gi,
    ],
  },
  {
    tag: 'Isolation',
    patterns: [
      /\bdo(?:n['’]?t|\s+not)\s+hang\s+up\b/gi,
      /\bstay\s+on\s+(?:the|this)\s+(?:line|call)\b/gi,
      /\bremain\s+on\s+(?:the|this)\s+(?:line|call)\b/gi,
      /\bdo(?:n['’]?t|\s+not)\s+tell\s+(?:(?:anyone|anybody)(?:\s+else)?|(?:my\s+|your\s+|the\s+)?family|the\s+bank|your\s+bank)\b/gi,
      /\bkeep\s+this\s+(?:confidential|secret|between\s+us|a\s+secret)\b/gi,
      /\bdo(?:n['’]?t|\s+not)\s+call\s+(?:anyone|anybody|back|the\s+bank|your\s+bank)\b/gi,
      /\bstay\s+with\s+me\s+on\s+this\s+call\b/gi,
    ],
  },
  {
    tag: 'Info harvesting',
    patterns: [
      new RegExp(ASK_CLAUSE, 'gi'),
      new RegExp(PAY_CLAUSE, 'gi'),
      new RegExp(TRANSFER_CLAUSE, 'gi'),
      new RegExp(REMOTE_ACCESS_CLAUSE, 'gi'),
      /\botp\b/gi,
      /\bone[-\s]?time\s+(?:pass\s*code|passcode|code|password|pin)\b/gi,
      new RegExp(String.raw`\b${DIGITS}\s*(?:code|otp|pin)\b`, 'gi'),
      /\bverification\s+code\b/gi,
      /\b(?:confirmation|security)\s+code\b/gi,
      /\bupi\s+pin\b/gi,
      /\bpin\b/gi,
      /\bcvv\b/gi,
      /\bcvc\b/gi,
      /\b(?<!gift\s)card\s+(?:number|no\.?)\b/gi,
      /\baccount\s+number\b/gi,
      /\bssn\b/gi,
      /\bsocial\s+security\s+number\b/gi,
      /\b(?:aadhaar|aadhar|adhaar)(?:\s+number)?\b/gi,
      /\bremote\s+access\b/gi,
      /\banydesk\b/gi,
      /\bteamviewer\b/gi,
      /\bgift\s+cards?\b/gi,
      /\bupi\b/gi,
      /\bwire\s+transfer\b/gi,
      /\bcrypto(?:currency)?\b/gi,
      new RegExp(
        String.raw`\b(?:(?:processing|clearance|refundable|verification|customs|release|delivery|upi)\s+){1,3}fee\b`,
        'gi',
      ),
    ],
  },
]

type CandidateMatch = SignalMatch & { order: number }

function getSentenceBounds(text: string, index: number): [number, number] {
  let start = index
  while (start > 0 && !/[.!?।\n]/.test(text[start - 1])) start -= 1
  let end = index
  while (end < text.length && !/[.!?।\n]/.test(text[end])) end += 1
  return [start, end]
}

function hasAccountVerificationContext(
  masked: string,
  start: number,
  end: number,
): boolean {
  const [sentenceStart, sentenceEnd] = getSentenceBounds(masked, start)
  const before = masked.slice(sentenceStart, start)
  const after = masked.slice(end, sentenceEnd)
  const context = `${before} ${after}`
  return new RegExp(
    String.raw`\b(?:ask(?:ing|ed)?|send(?:ing)?|sent|give|giving|tell|telling|read|reading|share|sharing|confirm(?:ing)?|verify|verifying|provide|need(?:ed)?|want|enter|text|type|${RECEIVED}|code|otp|pin|cvv|card\s+number|bank\s+details|account\s+number|(?:aadhaar|aadhar|adhaar)|ssn|password|details)\b`,
    'i',
  ).test(context)
}

function collectLegacyMatches(
  original: string,
  masked: string,
  seenTags: readonly TacticTag[],
): SignalMatch[] {
  const seenSet = new Set(seenTags)
  const candidates: CandidateMatch[] = []
  let order = 0

  for (const rule of LEGACY_RULES) {
    for (const pattern of rule.patterns) {
      const regex = new RegExp(pattern.source, pattern.flags)
      for (const found of masked.matchAll(regex)) {
        const start = found.index
        const phrase = found[0]
        if (start === undefined || phrase.length === 0) continue

        candidates.push({
          phrase: original.slice(start, start + phrase.length),
          tag: rule.tag,
          points: TAG_WEIGHT[rule.tag],
          isRepeat: seenSet.has(rule.tag),
          start,
          end: start + phrase.length,
          order: order++,
        })
      }
    }
  }

  const accountVerification = /\baccount\s+verification\b/gi
  for (const found of masked.matchAll(accountVerification)) {
    const start = found.index
    const phrase = found[0]
    if (start === undefined || phrase.length === 0) continue
    const end = start + phrase.length
    if (!hasAccountVerificationContext(masked, start, end)) continue

    const [sentenceStart, sentenceEnd] = getSentenceBounds(masked, start)
    const hasExplicitClauseInSentence = candidates.some(
      (candidate) =>
        candidate.tag === 'Info harvesting' &&
        candidate.start >= sentenceStart &&
        candidate.start < sentenceEnd,
    )
    if (hasExplicitClauseInSentence) continue

    candidates.push({
      phrase: original.slice(start, end),
      tag: 'Info harvesting',
      points: TAG_WEIGHT['Info harvesting'],
      isRepeat: seenSet.has('Info harvesting'),
      start,
      end,
      order: order++,
    })
  }

  const byLongestThenPriority = [...candidates].sort(
    (a, b) =>
      b.end - b.start - (a.end - a.start) ||
      TAG_PRIORITY[b.tag] - TAG_PRIORITY[a.tag] ||
      a.start - b.start ||
      a.order - b.order,
  )

  const selected: CandidateMatch[] = []
  for (const candidate of byLongestThenPriority) {
    const conflict = selected.some(
      (chosen) => candidate.start < chosen.end && chosen.start < candidate.end,
    )
    if (!conflict) selected.push(candidate)
  }

  return selected
    .sort((a, b) => a.start - b.start || a.order - b.order)
    .map(({ phrase, tag, points, isRepeat, start, end }) => ({
      phrase,
      tag,
      points,
      isRepeat,
      start,
      end,
    }))
}

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number) {
  return aStart < bEnd && bStart < aEnd
}

/* -------------------------------------------------------------------------- */
/* Synergy matrix                                                             */
/* -------------------------------------------------------------------------- */

function computeSynergy(
  currentIds: ReadonlySet<ConceptId>,
  allIds: ReadonlySet<ConceptId>,
  baseScore = BASE_RISK_SCORE,
): { bonus: number; applied: string[] } {
  let bonus = 0
  const applied: string[] = []
  const has = (id: ConceptId) => allIds.has(id)
  const currentHas = (id: ConceptId) => currentIds.has(id)

  // Paraphrased code extraction: credential request + code that was just sent.
  if (
    has('credential_request') &&
    has('texted_digits') &&
    (currentHas('credential_request') || currentHas('texted_digits'))
  ) {
    bonus += 15
    applied.push('code_extraction')
  }

  // Family emergency + secrecy/payment, escalating to High when urgency and
  // money/secrecy occur together.
  const familyCurrent = currentHas('family_crisis')
  if (
    has('family_crisis') &&
    (has('secrecy_isolation') || has('payment_channel')) &&
    (familyCurrent ||
      currentHas('secrecy_isolation') ||
      currentHas('payment_channel'))
  ) {
    if (has('secrecy_isolation') && has('payment_channel')) {
      bonus += 25
      applied.push('family_crisis_secrecy_money')
    } else if (has('secrecy_isolation')) {
      bonus += has('urgency_threat') ? 25 : 15
      applied.push('family_crisis_secrecy')
    } else if (has('payment_channel')) {
      bonus += has('urgency_threat') ? 45 : 20
      applied.push('family_crisis_money')
    }
  }

  // Remote-access install combined with impersonation / payment / credential request.
  if (
    has('remote_access_install') &&
    (has('authority_impersonation') ||
      has('payment_channel') ||
      has('credential_request')) &&
    (currentHas('remote_access_install') ||
      currentHas('authority_impersonation') ||
      currentHas('payment_channel') ||
      currentHas('credential_request'))
  ) {
    bonus += 20
    applied.push('remote_access_combo')
  }

  // Student fee trap combined with urgency or a payment channel.
  if (
    has('student_fee_trap') &&
    (has('urgency_threat') || has('payment_channel')) &&
    (currentHas('student_fee_trap') ||
      currentHas('urgency_threat') ||
      currentHas('payment_channel'))
  ) {
    const studentTriple = has('urgency_threat') && has('payment_channel')
    bonus += studentTriple ? 35 : 15
    applied.push(studentTriple ? 'student_fee_urgency_combo' : 'student_fee_combo')
  }

  // Other multi-signal combinations of high-risk concepts reach High cleanly.
  const coreIds: ConceptId[] = [
    'credential_request',
    'payment_channel',
    'remote_access_install',
    'student_fee_trap',
    'family_crisis',
  ]
  if (coreIds.filter((id) => has(id)).length >= 2 && baseScore + bonus < 65) {
    const needed = 65 - baseScore - bonus
    if (needed > 0) {
      bonus += needed
      applied.push('multi_signal_high')
    }
  }

  return { bonus, applied }
}

/* -------------------------------------------------------------------------- */
/* Public scoring                                                             */
/* -------------------------------------------------------------------------- */

function scoreTurnInternal(
  text: string,
  previousScore: number,
  seenTags: TacticTag[],
  context: EngineContext,
  useMl: boolean,
): TurnScoreResult {
  const safePreviousScore = Number.isFinite(previousScore)
    ? previousScore
    : BASE_RISK_SCORE
  const normalized = normalizeForMatching(text)
  const { masked, safeIgnored } = maskCallerSafeClauses(normalized)
  const language: LanguageTag = detectLanguage(text)

  const { concepts, dampeners } = extractConcepts(text, masked)
  const activeConcepts: EngineConceptSignal[] = concepts.filter(
    (concept) => !concept.suppressed && concept.id !== 'benign_dampener',
  )

  const legacyRaw = collectLegacyMatches(text, masked, seenTags)
  const legacyKept = legacyRaw.filter(
    (match) => !isLegacyMatchSuppressed(match, dampeners, masked),
  )

  // Concept-derived matches fill spans not already covered by legacy clauses.
  const derivedCandidates: CandidateMatch[] = []
  let order = 0
  for (const concept of activeConcepts) {
    if (!concept.awardsTag || !concept.tactic) continue
    const coveredByLegacy = legacyKept.some((match) =>
      overlaps(concept.start, concept.end, match.start, match.end),
    )
    if (coveredByLegacy) continue
    derivedCandidates.push({
      phrase: concept.phrase,
      tag: concept.tactic,
      points: TAG_WEIGHT[concept.tactic],
      isRepeat: seenTags.includes(concept.tactic),
      start: concept.start,
      end: concept.end,
      order: order++,
    })
  }

  // Deduplicate derived spans: prefer longer/more specific, then tag priority.
  const sortedDerived = [...derivedCandidates].sort(
    (a, b) =>
      b.end - b.start - (a.end - a.start) ||
      TAG_PRIORITY[b.tag] - TAG_PRIORITY[a.tag] ||
      a.start - b.start ||
      a.order - b.order,
  )
  const selectedDerived: CandidateMatch[] = []
  for (const candidate of sortedDerived) {
    const conflict =
      legacyKept.some((match) =>
        overlaps(candidate.start, candidate.end, match.start, match.end),
      ) ||
      selectedDerived.some((chosen) =>
        overlaps(candidate.start, candidate.end, chosen.start, chosen.end),
      )
    if (!conflict) selectedDerived.push(candidate)
  }

  const matches: SignalMatch[] = [...legacyKept, ...selectedDerived]
    .sort((a, b) => a.start - b.start || b.end - a.end)
    .map(({ phrase, tag, points, isRepeat, start, end }) => ({
      phrase,
      tag,
      points,
      isRepeat,
      start,
      end,
    }))

  // Unified per-turn tactic budget.
  const matchedTags = new Set<TacticTag>()
  const nextSeenTags: TacticTag[] = []
  for (const tag of seenTags) {
    if (!nextSeenTags.includes(tag)) nextSeenTags.push(tag)
  }
  const orderTags: TacticTag[] = []
  for (const match of matches) {
    if (!matchedTags.has(match.tag)) orderTags.push(match.tag)
    matchedTags.add(match.tag)
  }
  for (const concept of activeConcepts) {
    if (concept.awardsTag && concept.tactic && !matchedTags.has(concept.tactic)) {
      orderTags.push(concept.tactic)
      matchedTags.add(concept.tactic)
    }
  }
  for (const tag of orderTags) {
    if (!nextSeenTags.includes(tag)) nextSeenTags.push(tag)
  }

  const seenSet = new Set(seenTags)
  let tagDelta = 0
  for (const tag of matchedTags) {
    tagDelta += TAG_WEIGHT[tag] + (seenSet.has(tag) ? REPEAT_PENALTY : 0)
  }

  const baseScore = Math.min(
    MAX_RISK_SCORE,
    Math.max(BASE_RISK_SCORE, safePreviousScore + tagDelta),
  )

  const currentConceptIds = new Set<ConceptId>()
  for (const concept of activeConcepts) currentConceptIds.add(concept.id)
  const allConceptIds = new Set<ConceptId>(context.previousConceptIds ?? [])
  for (const id of currentConceptIds) allConceptIds.add(id)

  const { bonus: rawSynergy } =
    baseScore >= 65
      ? { bonus: 0 }
      : computeSynergy(currentConceptIds, allConceptIds, baseScore)
  const synergy = baseScore >= 65 ? 0 : rawSynergy

  const deltaLayer1 = tagDelta + synergy
  let mlResult: ReturnType<typeof classifyCallerText> | undefined
  let mlBump = 0
  let mlApplied = false

  if (useMl) {
    mlResult = classifyCallerText(text)
    const benignGuarded =
      (safeIgnored && matches.length === 0) ||
      (dampeners.length > 0 && activeConcepts.length === 0 && legacyKept.length === 0)
    const isShortGreeting = text.trim().length < 20
    const layer1Empty = matches.length === 0 && activeConcepts.length === 0
    if (!benignGuarded && !isShortGreeting && baseScore < 65) {
      if (layer1Empty) {
        if (mlResult.strong) {
          mlBump = 25
          mlApplied = true
        }
      } else if (baseScore >= 15) {
        if (mlResult.strong) {
          mlBump = 20
          mlApplied = true
        } else if (mlResult.triggered && baseScore >= 20) {
          mlBump = 15
          mlApplied = true
        }
      }
    }
  }

  const delta = deltaLayer1 + mlBump
  const score = Math.min(
    MAX_RISK_SCORE,
    Math.max(BASE_RISK_SCORE, safePreviousScore + tagDelta + synergy + mlBump),
  )

  const nextConceptIds: ConceptId[] = []
  for (const concept of activeConcepts) {
    if (!nextConceptIds.includes(concept.id)) nextConceptIds.push(concept.id)
  }

  return {
    score,
    delta,
    band: getBand(score),
    matches,
    nextSeenTags,
    safeIgnored,
    concepts: concepts.map((concept): ConceptSignal => ({
      id: concept.id,
      strength: concept.strength,
      ...(concept.tactic ? { tactic: concept.tactic } : {}),
      phrase: concept.phrase,
      start: concept.start,
      end: concept.end,
      language: concept.language,
      ...(concept.suppressed ? { suppressed: true } : {}),
    })),
    nextConceptIds,
    language,
    dampened: dampeners.length > 0,
    ...(mlResult
      ? {
          ml: {
            signal: Number(mlResult.signal.toFixed(6)),
            cues: mlResult.topCues.map((c) => c.cue),
            applied: mlApplied,
            bump: mlBump,
          },
        }
      : {}),
  }
}

export function scoreTurn(
  text: string,
  previousScore = BASE_RISK_SCORE,
  seenTags: TacticTag[] = [],
  context: EngineContext = {},
): TurnScoreResult {
  return scoreTurnInternal(text, previousScore, seenTags, context, true)
}

/** Internal helper for Rules-Only ablation comparisons. */
export function scoreTurnRulesOnly(
  text: string,
  previousScore = BASE_RISK_SCORE,
  seenTags: TacticTag[] = [],
  context: EngineContext = {},
): TurnScoreResult {
  return scoreTurnInternal(text, previousScore, seenTags, context, false)
}

/* -------------------------------------------------------------------------- */
/* Highlighting                                                               */
/* -------------------------------------------------------------------------- */

export function splitHighlightedSegments(
  text: string,
  matches: SignalMatch[],
): HighlightSegment[] {
  if (text.length === 0) return []

  const ordered = matches
    .map((match) => ({
      tag: match.tag,
      start: Math.max(0, Math.min(text.length, match.start)),
      end: Math.max(0, Math.min(text.length, match.end)),
    }))
    .filter((match) => match.end > match.start)
    .sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start))

  const segments: HighlightSegment[] = []
  let cursor = 0

  for (const match of ordered) {
    const start = Math.max(match.start, cursor)
    if (match.end <= start) continue
    if (start > cursor) {
      segments.push({ text: text.slice(cursor, start) })
    }
    segments.push({ text: text.slice(start, match.end), tag: match.tag })
    cursor = match.end
  }

  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor) })
  }

  return segments
}
