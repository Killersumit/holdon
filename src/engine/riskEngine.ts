/**
 * Deterministic local risk engine.
 *
 * Pure TypeScript: no network calls, no external dependencies, no randomness.
 * Every call to `scoreTurn` is a pure function of (text, previousScore, seenTags).
 *
 * Honesty note: this is a transparent regex rule scorer for the "Risk score"
 * (5–99), not a probability or an AI confidence value.
 */

export type TacticTag = 'Authority' | 'Urgency' | 'Isolation' | 'Info harvesting'

export type RiskBand = 'Low' | 'Caution' | 'High'

export type SignalMatch = {
  phrase: string
  tag: TacticTag
  /** Base weight of the tactic. Only the first match per tag contributes to `delta`. */
  points: number
  /** True when the tag was already present in `seenTags` before this turn (+5 to delta). */
  isRepeat: boolean
  start: number
  end: number
}

export type TurnScoreResult = {
  score: number
  delta: number
  band: RiskBand
  matches: SignalMatch[]
  nextSeenTags: TacticTag[]
  safeIgnored: boolean
}

export type HighlightSegment = {
  text: string
  tag?: TacticTag
}

export const BASE_RISK_SCORE = 5
export const MAX_RISK_SCORE = 99

export function getBand(score: number): RiskBand {
  if (score < 30) return 'Low'
  if (score < 65) return 'Caution'
  return 'High'
}

/* -------------------------------------------------------------------------- */
/* Shared phrase fragments (casual typo tolerant)                             */
/* -------------------------------------------------------------------------- */

/** Matches "do not", "don't", "don’t", and the common typo "dont". */
const DONT = String.raw`(?:do\s+not|don['’]?t)`

/** Matches "your", "ur", and the spaced typo "u r". */
const YOUR = String.raw`(?:your|ur|u\s+r)`

/** Matches "6-digit", "6 digit", "6digit" etc. */
const DIGITS = String.raw`\d(?:\s*-\s*|\s+)?digits?`

/** Matches "received", "recived", and "recieved". */
const RECEIVED = String.raw`rec(?:e|ie)?ived`

const CREDENTIAL = String.raw`(?:otp|one[-\s]?time\s+(?:pass\s*code|passcode|code|password|pin)|${DIGITS}\s*(?:code|otp|pin|password)|verification\s+code|(?:confirmation|security)\s+code|upi\s+pin|pin|cvv|cvc|card\s+(?:number|no\.?)|bank\s+(?:account\s+)?details|account\s+number|ssn|social\s+security\s+number|(?:aadhaar|aadhar|adhaar)(?:\s+number)?|password)`

const ASK_VERB = String.raw`(?:give|send|tell|read|share|confirm|verify|provide|text|type|forward)`
const ASK_CLAUSE = String.raw`\b${ASK_VERB}\s+(?:(?:me|us|to\s+me|to\s+us)\s+)?(?:(?:the|a|an|that|those|these|${YOUR})\s+)?${CREDENTIAL}(?![a-z0-9])`

const PAY_CLAUSE = String.raw`\bpay\s+(?:(?:the|a|an|this|that)\s+)?(?:(?:processing|clearance|refundable|verification|customs|release|delivery|upi)\s+){0,3}fee(?:\s+(?:via|through|using|by|on)\s+(?:upi|wire(?:\s+transfer)?|gift\s+cards?|crypto(?:currency)?|bank\s+transfer))?\b`

const TRANSFER_CLAUSE = String.raw`\b(?:send|transfer|move)\s+(?:(?:the|that|some|your)\s+)?(?:money|funds|cash)\s+(?:(?:via|through|using|by|to|into|onto)\s+)?(?:(?:a|an|the|your)\s+)?(?:safe\s+account|secure\s+account|safe\s+place|upi|wire(?:\s+transfer)?|gift\s+cards?|crypto(?:currency)?(?:\s+wallet)?|bank\s+transfer|another\s+account)\b`

const REMOTE_ACCESS_CLAUSE = String.raw`\binstall\s+(?:anydesk|teamviewer|remote\s+access|(?:a\s+)?remote\s+access\s+(?:app|tool|software))\b`

/* -------------------------------------------------------------------------- */
/* Safe-clause filtering                                                      */
/* -------------------------------------------------------------------------- */

/**
 * A credential / fee noun that legitimate safety warnings mention.
 * Kept in one place so every safe clause can accept coordinated lists such as
 * "OTP or PIN", "OTP, PIN, or card number", "OTP/PIN".
 */
const SAFE_ITEM = String.raw`(?:otp|one[-\s]?time\s+(?:pass\s*code|passcode|code)|verification\s+code|pin|passcode|password|code|card(?:\s+(?:number|details))?|cvv|cvc|account\s+number|bank\s+details|ssn|(?:aadhaar|aadhar|adhaar)|fee|money|funds|gift\s+cards?)`
const SAFE_SEP = String.raw`(?:\s*,\s*(?:(?:or|and)\s+)?|\s*\/\s*|\s+(?:or|and)\s+)`
const SAFE_ITEM_LIST = String.raw`(?:${SAFE_SEP}(?:(?:your|the)\s+)?${SAFE_ITEM})*`

/**
 * Legitimate anti-scam phrasing. Each match is replaced with same-length spaces
 * before tactic regexes run, so character indices stay aligned with the
 * original string and the safe wording cannot trigger a false positive.
 */
const SAFE_PATTERNS: readonly RegExp[] = [
  // "We will never ask for your OTP or PIN over the phone."
  new RegExp(
    String.raw`\bwe(?:['’]ll|\s+will)?\s+never\s+(?:ask|request|require)\s+(?:you\s+)?(?:for\s+|to\s+(?:share|give|tell|read|provide|send|confirm)\s+(?:us\s+|me\s+)?)?(?:your\s+|the\s+)?${SAFE_ITEM}${SAFE_ITEM_LIST}`,
    'gi',
  ),
  // "Never share your OTP or PIN with anyone."
  // "Never share your code with anyone on a call."
  new RegExp(
    String.raw`\bnever\s+(?:share|give|send|tell|read|pay|provide|disclose|install)\s+(?:(?:your|the|any|this)\s+)?${SAFE_ITEM}${SAFE_ITEM_LIST}(?:\s+(?:with|to)\s+(?:anyone|anybody|anyone\s+else|the\s+caller|them))?`,
    'gi',
  ),
  // "Never tell anyone your OTP or PIN."
  new RegExp(
    String.raw`\bnever\s+tell\s+(?:anyone|anybody)\s+(?:your\s+|the\s+)?${SAFE_ITEM}${SAFE_ITEM_LIST}`,
    'gi',
  ),
  // "Hang up and call the number on the back of your card."
  /\bhang\s+up\s+and\s+call\s+the\s+number\s+on\s+the\s+back\s+of\s+(?:your|the)\s+card\b/gi,
  // "Do not share / give / pay any OTP, PIN, code, or fee."
  new RegExp(
    String.raw`\b${DONT}\s+(?:share|give|pay|send|transfer|provide|read|install)\s+(?:(?:any|the|your|this|these)\s+)?${SAFE_ITEM}${SAFE_ITEM_LIST}`,
    'gi',
  ),
  // "Verify directly in our official app."
  /\bverify\s+(?:(?:this|it|your\s+account|the\s+request)\s+)?(?:directly\s+)?(?:in|through|using|via)\s+(?:our|the)\s+official\s+(?:app|application|website|site)\b/gi,
  // "No action needed." / "No action is required."
  /\bno\s+action\s+(?:is\s+)?(?:needed|required|necessary)\b/gi,
]

function maskSafeClauses(text: string): { masked: string; safeIgnored: boolean } {
  let masked = text
  let safeIgnored = false

  for (const pattern of SAFE_PATTERNS) {
    const regex = new RegExp(pattern.source, pattern.flags)
    masked = masked.replace(regex, (match) => {
      if (match.length === 0) return match
      safeIgnored = true
      return ' '.repeat(match.length)
    })
  }

  return { masked, safeIgnored }
}

/* -------------------------------------------------------------------------- */
/* Tactic rules                                                               */
/* -------------------------------------------------------------------------- */

type TacticRule = {
  readonly tag: TacticTag
  readonly weight: number
  readonly patterns: readonly RegExp[]
}

const AUTHORITY_WEIGHT = 10
const URGENCY_WEIGHT = 15
const ISOLATION_WEIGHT = 20
const INFO_HARVESTING_WEIGHT = 30
const REPEAT_PENALTY = 5

const TACTIC_RULES: readonly TacticRule[] = [
  {
    tag: 'Authority',
    weight: AUTHORITY_WEIGHT,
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
    weight: URGENCY_WEIGHT,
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
    weight: ISOLATION_WEIGHT,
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
    weight: INFO_HARVESTING_WEIGHT,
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

/* -------------------------------------------------------------------------- */
/* Scoring                                                                    */
/* -------------------------------------------------------------------------- */

type CandidateMatch = SignalMatch & { order: number }

const TAG_PRIORITY: Record<TacticTag, number> = {
  'Info harvesting': 4,
  Isolation: 3,
  Urgency: 2,
  Authority: 1,
}

function getSentenceBounds(text: string, index: number): [number, number] {
  let start = index
  while (start > 0 && !/[.!?]/.test(text[start - 1])) start -= 1
  let end = index
  while (end < text.length && !/[.!?]/.test(text[end])) end += 1
  return [start, end]
}

/**
 * "account verification" is only a tactic when paired with a request to send
 * or share a code / credential detail in the same sentence.
 */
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

/**
 * Run every tactic regex against the masked text, then keep a clean,
 * non-overlapping set of spans sorted by `start`. Overlapping candidates are
 * resolved in favor of the longest clause span (ties break by tactic
 * priority, then earlier start), so full action clauses never get split by a
 * shorter keyword fallback.
 */
function collectMatches(
  text: string,
  masked: string,
  seenTags: readonly TacticTag[],
): SignalMatch[] {
  const seenSet = new Set(seenTags)
  const candidates: CandidateMatch[] = []
  let order = 0

  for (const rule of TACTIC_RULES) {
    for (const pattern of rule.patterns) {
      const regex = new RegExp(pattern.source, pattern.flags)
      for (const found of masked.matchAll(regex)) {
        const start = found.index
        const phrase = found[0]
        if (start === undefined || phrase.length === 0) continue

        candidates.push({
          phrase: text.slice(start, start + phrase.length),
          tag: rule.tag,
          points: rule.weight,
          isRepeat: seenSet.has(rule.tag),
          start,
          end: start + phrase.length,
          order: order++,
        })
      }
    }
  }

  // Conditional "account verification" clause: only when paired with a
  // credential/code request, and without duplicating an explicit clause in the
  // same sentence.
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
      phrase: text.slice(start, end),
      tag: 'Info harvesting',
      points: INFO_HARVESTING_WEIGHT,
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
    const overlaps = selected.some(
      (chosen) => candidate.start < chosen.end && chosen.start < candidate.end,
    )
    if (!overlaps) selected.push(candidate)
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

/**
 * Score a single caller turn.
 *
 * - Safe clauses are masked first and never produce matches.
 * - Each distinct tag is scored at most once per turn (base weight), plus 5
 *   when that tag already appeared in `seenTags`.
 * - `score` is clamped to [BASE_RISK_SCORE, MAX_RISK_SCORE].
 */
export function scoreTurn(
  text: string,
  previousScore = BASE_RISK_SCORE,
  seenTags: TacticTag[] = [],
): TurnScoreResult {
  const { masked, safeIgnored } = maskSafeClauses(text)
  const matches = collectMatches(text, masked, seenTags)

  const scoredTags = new Set<TacticTag>()
  const nextSeenTags: TacticTag[] = []
  for (const tag of seenTags) {
    if (!nextSeenTags.includes(tag)) nextSeenTags.push(tag)
  }

  let delta = 0
  for (const match of matches) {
    if (!scoredTags.has(match.tag)) {
      scoredTags.add(match.tag)
      delta += match.points + (match.isRepeat ? REPEAT_PENALTY : 0)
    }
    if (!nextSeenTags.includes(match.tag)) nextSeenTags.push(match.tag)
  }

  const score = Math.min(
    MAX_RISK_SCORE,
    Math.max(BASE_RISK_SCORE, previousScore + delta),
  )

  return {
    score,
    delta,
    band: getBand(score),
    matches,
    nextSeenTags,
    safeIgnored,
  }
}

/* -------------------------------------------------------------------------- */
/* Highlighting                                                               */
/* -------------------------------------------------------------------------- */

/**
 * Slice `text` into plain-text segments, tagging those covered by `matches`.
 * Returns plain strings only so React can render the result as text nodes
 * (never HTML). Concatenating every `segment.text` reproduces `text` exactly.
 */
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

/* -------------------------------------------------------------------------- */
/* Two-way user reply analyzer                                                */
/* -------------------------------------------------------------------------- */

export type UserMistakeKind =
  | 'credential_leak'
  | 'payment_agree'
  | 'link_agree'
  | 'isolation_agree'
  | 'compliance'

export type UserVerdict = 'exposed' | 'risky' | 'neutral' | 'safe'

export type UserMistake = {
  kind: UserMistakeKind
  phrase: string
  warning: string
  exposedItem?: string
  start: number
  end: number
}

export type UserReplyAnalysis = {
  verdict: UserVerdict
  mistakes: UserMistake[]
  safeSignals: string[]
  coachingNote: string
}

export type UserMistakeSegment = {
  text: string
  mistake?: UserMistake
}

type SafeSignalRule = {
  readonly label: string
  readonly pattern: RegExp
}

const NOT_ME = String.raw`(?:won['’]?t|will\s+not|am\s+not|i['’]?m\s+not|i\s+am\s+not)`
const WILL_ME = String.raw`(?:i['’]?ll|i\s+will|i['’]?m\s+going\s+to|i['’]?m\s+gonna|let\s+me|i['’]?m|i\s+am)`

const USER_SAFE_RULES: readonly SafeSignalRule[] = [
  {
    label: 'Hanging up',
    pattern: new RegExp(
      String.raw`\b${WILL_ME}\s+(?:just\s+)?(?:hang\s+up|hanging\s+up|end\s+(?:this|the)\s+call|ending\s+(?:this|the)\s+call)\b`,
      'gi',
    ),
  },
  {
    label: 'Verifying independently on your own',
    pattern: new RegExp(
      String.raw`\b${WILL_ME}\s+(?:just\s+)?(?:call|contact|check|verify|calling|contacting|checking|verifying)\b[^.!?,;]*\b(?:bank|college|school|office|company|courier|official|myself|on\s+my\s+own|number\s+on\s+the\s+back|website|app)\b`,
      'gi',
    ),
  },
  {
    label: 'Involving family or someone you trust',
    pattern: new RegExp(
      String.raw`\b(?:${WILL_ME}|i\s+want\s+to)\s+(?:ask|tell|talk\s+to|check\s+with|call|asking|telling|talking\s+to|checking\s+with|calling)\s+(?:my\s+)?(?:family|mom|dad|wife|husband|friend|daughter|son|partner|parents|someone\s+i\s+trust)\b`,
      'gi',
    ),
  },
  {
    label: 'Refused to share a code or ID',
    pattern: new RegExp(
      String.raw`\b(?:i\s+)?${NOT_ME}\s+(?:going\s+to\s+|ever\s+)?(?:shar(?:e|ing)|giv(?:e|ing)|tell(?:ing)?|read(?:ing)?|send(?:ing)?|provid(?:e|ing)|confirm(?:ing)?|typ(?:e|ing)|enter(?:ing)?|disclos(?:e|ing)|reveal(?:ing)?)\b[^.!?,;]*\b(?:otp|code|pin|password|cvv|cvc|card(?:\s+number)?|aadhaar|aadhar|adhaar|\bid\b|details|number)\b`,
      'gi',
    ),
  },
  {
    label: 'Refused to pay or transfer money',
    pattern: new RegExp(
      String.raw`\b(?:i\s+)?${NOT_ME}\s+(?:going\s+to\s+|ever\s+)?(?:pay(?:ing)?|send(?:ing)?|transfer(?:ring)?|deposit(?:ing)?|wir(?:e|ing)|buy(?:ing)?\s+gift\s+cards?)\b[^.!?,;]*`,
      'gi',
    ),
  },
  {
    label: 'Refused to keep a secret',
    pattern: new RegExp(
      String.raw`\b(?:i\s+)?${NOT_ME}\s+(?:going\s+to\s+)?(?:keep\s+(?:this|it)\s+(?:a\s+)?(?:secret|confidential)|stay\s+silent|hide\s+this|lie\s+to)\b`,
      'gi',
    ),
  },
  {
    label: 'Refused to open a link',
    pattern: new RegExp(
      String.raw`\b(?:i\s+)?${NOT_ME}\s+(?:going\s+to\s+)?(?:open|click|tap|visit|download|send)\b[^.!?,;]*\b(?:link|website|url|app)\b`,
      'gi',
    ),
  },
  {
    label: 'Refused to follow instructions',
    pattern: new RegExp(
      String.raw`\b(?:i\s+)?${NOT_ME}\s+(?:going\s+to\s+)?(?:do\s+(?:that|what\s+you\s+say)|follow\s+your\s+instructions)\b`,
      'gi',
    ),
  },
]

function maskUserSafeClauses(text: string): {
  masked: string
  safeSignals: string[]
} {
  let masked = text
  const safeSignals: string[] = []

  for (const rule of USER_SAFE_RULES) {
    const probe = new RegExp(rule.pattern.source, rule.pattern.flags)
    if (probe.test(text) && !safeSignals.includes(rule.label)) {
      safeSignals.push(rule.label)
    }
    const regex = new RegExp(rule.pattern.source, rule.pattern.flags)
    masked = masked.replace(regex, (match) =>
      match.length === 0 ? match : ' '.repeat(match.length),
    )
  }

  return { masked, safeSignals }
}

type MistakeCandidate = {
  kind: UserMistakeKind
  phrase: string
  warning: string
  exposedItem?: string
  start: number
  end: number
  order: number
}

const USER_DIGIT_SEQUENCE = /\b(?:\d[\s-]?){3,}\d\b/g

const USER_CREDENTIAL_PHRASE_PATTERNS: readonly RegExp[] = [
  /\b(?:here\s+is|here['’]?s|this\s+is)\s+(?:the|my)?\s*(?:otp|one[-\s]?time\s+(?:code|passcode|password)|verification\s+code|security\s+code|code|pin|password|cvv|cvc|card\s+number|aadhaar(?:\s+number)?|account\s+number)\b/gi,
  /\b(?:my\s+)?(?:otp|pin|verification\s+code|security\s+code|cvv|cvc|password|card\s+number)\s+is\b/gi,
  /\b(?:it|the\s+(?:code|otp|pin))\s+(?:starts|begins)\s+with\b/gi,
  /\b(?:i['’]?ll|i\s+will|i\s+can|i['’]?m\s+going\s+to|let\s+me)\s+(?:just\s+)?(?:read|give|tell|share|send|provide)\s+(?:you\s+)?(?:the|my)?\s*(?:otp|one[-\s]?time\s+(?:code|passcode|password)|verification\s+code|security\s+code|code|pin|password|cvv|cvc|card\s+number|aadhaar(?:\s+number)?|account\s+number)\b/gi,
]

const USER_PAYMENT_PATTERNS: readonly RegExp[] = [
  /\b(?:i['’]?ll|i\s+will|i['’]?m\s+going\s+to|i['’]?m\s+gonna|let\s+me|i\s+can|i['’]?m\s+happy\s+to)\s+(?:just\s+)?(?:pay|transfer|send|deposit|wire|top\s+up|buy\s+gift\s+cards?|charge)\b[^.!?,;]*/gi,
  /\b(?:okay|ok|sure|fine|yes)[,.! ]+(?:i['’]?ll|i\s+will)\s+(?:just\s+)?(?:pay|transfer|send|deposit|wire|buy\s+gift\s+cards?)\b[^.!?,;]*/gi,
  /\b(?:go\s+ahead\s+and\s+)?(?:charge|bill|use)\s+my\s+card\b/gi,
]

const USER_LINK_PATTERNS: readonly RegExp[] = [
  /\b(?:i['’]?ll|i\s+will|i['’]?m\s+going\s+to|i['’]?m\s+gonna|let\s+me|i\s+can)\s+(?:just\s+)?(?:open|click|tap|visit|download|follow)\s+(?:the|that|this|your)?\s*(?:link|website|site|url|app)\b[^.!?,;]*/gi,
  /\b(?:okay|ok|sure|fine|yes)[,.! ]+(?:open|click|tap)\s+(?:the|that|this|your)?\s*(?:link|website|site|url)\b[^.!?,;]*/gi,
  /\b(?:send|share|text)\s+(?:me\s+)?(?:the|that|a)?\s*link\b/gi,
]

const USER_ISOLATION_PATTERNS: readonly RegExp[] = [
  /\b(?:(?:okay|ok|sure|yes)[,.! ]+)?(?:i\s+)?(?:won['’]?t|will\s+not|am\s+not\s+going\s+to)\s+(?:tell|say|mention)\s+(?:anyone|anybody|my\s+family|my\s+wife|my\s+husband|my\s+parents|the\s+bank|my\s+bank)\b[^.!?,;]*/gi,
  /\b(?:i['’]?ll|i\s+will|i['’]?m\s+going\s+to|i['’]?m\s+gonna|i\s+can)\s+(?:keep\s+(?:this|it)\s+(?:a\s+)?(?:secret|confidential|between\s+us)|stay\s+(?:on\s+the\s+line|on\s+this\s+(?:line|call)|on\s+the\s+call)|not\s+tell\s+anyone)\b[^.!?,;]*/gi,
  /\b(?:i['’]?m\s+alone|no\s+one\s+else\s+is\s+(?:here|with\s+me)|nobody\s+else\s+is\s+here)\b/gi,
  /\b(?:i\s+)?(?:won['’]?t|will\s+not)\s+hang\s+up\b/gi,
]

const USER_COMPLIANCE_PATTERNS: readonly RegExp[] = [
  /\b(?:okay|ok|sure|yes|fine|alright)[,.! ]+(?:go\s+ahead|do\s+it|whatever\s+you\s+say|i['’]?ll\s+do\s+(?:it|that)|tell\s+me\s+what\s+to\s+do)\b/gi,
  /\b(?:i['’]?ll\s+do\s+whatever\s+you\s+say|tell\s+me\s+what\s+(?:to\s+do|i\s+need\s+to\s+do)|what\s+do\s+i\s+need\s+to\s+do|i['’]?ll\s+follow\s+your\s+instructions|go\s+ahead)\b/gi,
]

function describeCredentialLeak(
  textLower: string,
  phrase: string,
): { warning: string; exposedItem: string } {
  if (/card|cvv|cvc|visa|mastercard|expir/.test(textLower)) {
    return {
      warning:
        'You shared card details — hang up and block your card right now.',
      exposedItem: `Shared card digits: ${phrase}`,
    }
  }
  if (
    /aadhaar|aadhar|adhaar|ssn|social\s+security|\bid\b|passport|dob|birth/.test(
      textLower,
    )
  ) {
    return {
      warning:
        'You shared ID details — hang up and contact the official office or your bank.',
      exposedItem: `Shared ID digits: ${phrase}`,
    }
  }
  if (/otp|code|pin|password|verification/.test(textLower)) {
    return {
      warning:
        'You shared a code — hang up and contact your bank or provider now.',
      exposedItem: `Shared a verification code: ${phrase}`,
    }
  }
  return {
    warning:
      'You shared a sensitive number — hang up and verify through an official channel.',
    exposedItem: `Shared a sensitive number: ${phrase}`,
  }
}

function collectUserMistakes(
  text: string,
  masked: string,
): UserMistake[] {
  const textLower = text.toLowerCase()
  const candidates: MistakeCandidate[] = []
  let order = 0

  const push = (
    kind: UserMistakeKind,
    start: number,
    end: number,
    warning: string,
    exposedItem?: string,
  ) => {
    if (start < 0 || end > text.length || end <= start) return
    candidates.push({
      kind,
      phrase: text.slice(start, end),
      warning,
      exposedItem,
      start,
      end,
      order: order++,
    })
  }

  // 1. 4+ digit sequences, expanded to include the nearby credential label.
  for (const found of masked.matchAll(USER_DIGIT_SEQUENCE)) {
    const startIndex = found.index
    if (startIndex === undefined) continue
    const rawEnd = startIndex + found[0].length
    let start = startIndex

    let clauseStart = 0
    for (let i = startIndex - 1; i >= 0; i -= 1) {
      if (/[.!?,;]/.test(text[i])) {
        clauseStart = i + 1
        break
      }
    }
    const prefix = text.slice(clauseStart, startIndex)
    const keywordRegex =
      /\b(?:otp|one[-\s]?time\s+(?:code|passcode|password)|verification\s+code|security\s+code|code|pin|password|cvv|cvc|card\s+number|aadhaar|aadhar|adhaar|account\s+number|dob|date\s+of\s+birth|starts?\s+with|begins?\s+with|ends?\s+in)\b/gi
    let lastKeywordStart = -1
    for (const keyword of prefix.matchAll(keywordRegex)) {
      if (keyword.index !== undefined) lastKeywordStart = keyword.index
    }
    if (lastKeywordStart >= 0) start = clauseStart + lastKeywordStart

    const { warning, exposedItem } = describeCredentialLeak(
      textLower,
      text.slice(start, rawEnd),
    )
    push('credential_leak', start, rawEnd, warning, exposedItem)
  }

  // 2. Credential phrases without digits ("here is the code").
  for (const pattern of USER_CREDENTIAL_PHRASE_PATTERNS) {
    const regex = new RegExp(pattern.source, pattern.flags)
    for (const found of masked.matchAll(regex)) {
      const start = found.index
      if (start === undefined || found[0].length === 0) continue
      const end = start + found[0].length
      const { warning, exposedItem } = describeCredentialLeak(
        textLower,
        text.slice(start, end),
      )
      push('credential_leak', start, end, warning, exposedItem)
    }
  }

  // 3. Agreeing to pay, transfer, deposit, or buy gift cards.
  for (const pattern of USER_PAYMENT_PATTERNS) {
    const regex = new RegExp(pattern.source, pattern.flags)
    for (const found of masked.matchAll(regex)) {
      const start = found.index
      if (start === undefined || found[0].length === 0) continue
      const end = start + found[0].length
      push(
        'payment_agree',
        start,
        end,
        'Agreeing to pay or transfer money is risky — stop and verify through an official channel.',
        `Agreed to pay or transfer money: ${text.slice(start, end)}`,
      )
    }
  }

  // 4. Agreeing to open or ask for a link.
  for (const pattern of USER_LINK_PATTERNS) {
    const regex = new RegExp(pattern.source, pattern.flags)
    for (const found of masked.matchAll(regex)) {
      const start = found.index
      if (start === undefined || found[0].length === 0) continue
      const end = start + found[0].length
      push(
        'link_agree',
        start,
        end,
        'Do not open or request a link from the caller — hang up and use the official app.',
        `Agreed to open a caller link: ${text.slice(start, end)}`,
      )
    }
  }

  // 5. Agreeing to secrecy, staying on the line, or being alone.
  for (const pattern of USER_ISOLATION_PATTERNS) {
    const regex = new RegExp(pattern.source, pattern.flags)
    for (const found of masked.matchAll(regex)) {
      const start = found.index
      if (start === undefined || found[0].length === 0) continue
      const end = start + found[0].length
      push(
        'isolation_agree',
        start,
        end,
        'You agreed to secrecy or staying on the line — hang up and tell someone you trust.',
        `Agreed to secrecy or staying on the call: ${text.slice(start, end)}`,
      )
    }
  }

  // 6. Generic compliance with the caller's instructions.
  for (const pattern of USER_COMPLIANCE_PATTERNS) {
    const regex = new RegExp(pattern.source, pattern.flags)
    for (const found of masked.matchAll(regex)) {
      const start = found.index
      if (start === undefined || found[0].length === 0) continue
      const end = start + found[0].length
      push(
        'compliance',
        start,
        end,
        "Slow down — don't follow the caller's instructions; hang up and verify on your own.",
        `Agreed to follow the caller's instructions: ${text.slice(start, end)}`,
      )
    }
  }

  // Resolve overlapping spans by longest clause, then tactically important kind.
  const kindPriority: Record<UserMistakeKind, number> = {
    credential_leak: 5,
    isolation_agree: 4,
    payment_agree: 3,
    link_agree: 2,
    compliance: 1,
  }
  const ordered = [...candidates].sort(
    (a, b) =>
      b.end - b.start - (a.end - a.start) ||
      kindPriority[b.kind] - kindPriority[a.kind] ||
      a.start - b.start ||
      a.order - b.order,
  )
  const selected: MistakeCandidate[] = []
  for (const candidate of ordered) {
    const overlaps = selected.some(
      (chosen) =>
        candidate.start < chosen.end && chosen.start < candidate.end,
    )
    if (!overlaps) selected.push(candidate)
  }

  return selected
    .sort((a, b) => a.start - b.start || a.order - b.order)
    .map(({ kind, phrase, warning, exposedItem, start, end }) => ({
      kind,
      phrase,
      warning,
      ...(exposedItem !== undefined ? { exposedItem } : {}),
      start,
      end,
    }))
}

function buildUserCoachingNote(
  verdict: UserVerdict,
  mistakes: UserMistake[],
  safeSignals: string[],
): string {
  if (verdict === 'exposed') {
    return 'You shared a sensitive code or number — hang up and contact your bank or provider right away.'
  }
  if (verdict === 'risky') {
    const kinds = new Set(mistakes.map((mistake) => mistake.kind))
    if (kinds.has('isolation_agree')) {
      return 'Secrecy protects scammers — hang up and tell someone you trust.'
    }
    if (kinds.has('payment_agree')) {
      return 'Agreeing to pay or transfer money is risky — stop and verify through an official channel.'
    }
    if (kinds.has('link_agree')) {
      return 'Do not open or request a link from the caller — hang up and use the official app.'
    }
    return "Slow down — don't follow the caller's instructions; hang up and verify on your own."
  }
  if (verdict === 'safe') {
    if (safeSignals.includes('Verifying independently on your own')) {
      return 'Good move — verifying on your own breaks the trap.'
    }
    if (safeSignals.includes('Involving family or someone you trust')) {
      return 'Good move — involving family helps you double-check the story.'
    }
    if (safeSignals.includes('Refused to share a code or ID')) {
      return 'Good move — you kept your code and personal details private.'
    }
    if (safeSignals.includes('Refused to pay or transfer money')) {
      return 'Good move — you refused to pay and kept control of your money.'
    }
    if (safeSignals.includes('Hanging up')) {
      return 'Good move — hanging up breaks the trap.'
    }
    return 'Good move — you pushed back safely, so keep control of the call.'
  }
  return "No clear mistake yet, but don't share codes, money, or agree to stay on the line."
}

/**
 * Analyze the user's own reply in real time.
 * Safe negations are masked first so phrases like "I won't share my OTP" or
 * "I am not paying" classify as safe with zero false mistakes.
 */
export function analyzeUserReply(text: string): UserReplyAnalysis {
  const trimmed = text.trim()
  if (!trimmed) {
    return {
      verdict: 'neutral',
      mistakes: [],
      safeSignals: [],
      coachingNote:
        "No reply yet — don't share codes, money, or agree to stay on the line.",
    }
  }

  const { masked, safeSignals } = maskUserSafeClauses(text)
  const mistakes = collectUserMistakes(text, masked)

  let verdict: UserVerdict
  if (mistakes.some((mistake) => mistake.kind === 'credential_leak')) {
    verdict = 'exposed'
  } else if (mistakes.length > 0) {
    verdict = 'risky'
  } else if (safeSignals.length > 0) {
    verdict = 'safe'
  } else {
    verdict = 'neutral'
  }

  return {
    verdict,
    mistakes,
    safeSignals,
    coachingNote: buildUserCoachingNote(verdict, mistakes, safeSignals),
  }
}

/**
 * Slice the user's reply into plain-text segments, marking exact mistake spans.
 */
export function splitMistakeSegments(
  text: string,
  mistakes: UserMistake[],
): UserMistakeSegment[] {
  if (text.length === 0) return []

  const ordered = [...mistakes]
    .map((mistake) => ({
      mistake,
      start: Math.max(0, Math.min(text.length, mistake.start)),
      end: Math.max(0, Math.min(text.length, mistake.end)),
    }))
    .filter((item) => item.end > item.start)
    .sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start))

  const segments: UserMistakeSegment[] = []
  let cursor = 0

  for (const item of ordered) {
    const start = Math.max(item.start, cursor)
    if (item.end <= start) continue
    if (start > cursor) {
      segments.push({ text: text.slice(cursor, start) })
    }
    segments.push({ text: text.slice(start, item.end), mistake: item.mistake })
    cursor = item.end
  }

  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor) })
  }

  return segments
}

/**
 * Suggest 2–3 calm spoken replies tailored to the active caller tactics and
 * the user's latest verdict.
 */
export function suggestNextReplies(
  tags: TacticTag[],
  userVerdict?: UserVerdict | string,
): string[] {
  const replies: string[] = []
  const add = (reply: string) => {
    if (replies.length < 3 && !replies.includes(reply)) replies.push(reply)
  }

  if (userVerdict === 'exposed' || userVerdict === 'risky') {
    add("I'm ending this call now and calling the official number on my card.")
    add(
      "I won't share anything else — I'm hanging up and checking my account myself.",
    )
  }

  const tagSet = new Set(tags)
  if (tagSet.has('Info harvesting')) {
    add("I won't share any code, PIN, or card details.")
    add("I'll hang up and check my account in the official app.")
  }
  if (tagSet.has('Isolation')) {
    add("I won't keep this a secret — I'm telling someone I trust.")
    add("I'm ending this call and calling the official number.")
  }
  if (tagSet.has('Urgency')) {
    add("I'm not rushing — I'll verify this through the official number.")
  }
  if (tagSet.has('Authority')) {
    add("I'll call the official number myself to confirm who you are.")
  }

  add("I'll verify this with the official number before doing anything.")
  add("I'm not sharing personal or payment details on this call.")
  add('I want to ask my family before I decide anything.')

  return replies.slice(0, 3)
}
