/**
 * Shared public types for the deterministic local risk engine.
 *
 * Pure TypeScript: no runtime code, no dependencies.
 */

export type TacticTag = 'Authority' | 'Urgency' | 'Isolation' | 'Info harvesting'

export type RiskBand = 'Low' | 'Caution' | 'High'

export type LanguageTag = 'en' | 'hinglish' | 'hi' | 'mixed'

export type ConceptId =
  | 'credential_request'
  | 'texted_digits'
  | 'payment_channel'
  | 'remote_access_install'
  | 'authority_impersonation'
  | 'family_crisis'
  | 'secrecy_isolation'
  | 'urgency_threat'
  | 'student_fee_trap'
  | 'benign_dampener'

export type ConceptStrength = 'weak' | 'medium' | 'strong'

export type ConceptSignal = {
  id: ConceptId
  strength: ConceptStrength
  /** Canonical tactic tag used for highlighting/scoring, when applicable. */
  tactic?: TacticTag
  phrase: string
  /** Offsets into the original (pre-normalization) string. */
  start: number
  end: number
  language: LanguageTag
  suppressed?: boolean
}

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
  /** Additive metadata — optional so existing UI consumers remain compatible. */
  concepts?: ConceptSignal[]
  nextConceptIds?: ConceptId[]
  language?: LanguageTag
  dampened?: boolean
  ml?: { signal: number; cues: string[]; applied: boolean; bump: number }
}

export type EngineContext = {
  /** Active concept ids from the immediately previous caller turn. */
  previousConceptIds?: ConceptId[]
}

export type HighlightSegment = {
  text: string
  tag?: TacticTag
}

export type UserMistakeKind =
  | 'credential_leak'
  | 'payment_agree'
  | 'link_agree'
  | 'isolation_agree'
  | 'compliance'

export type UserVerdict = 'exposed' | 'risky' | 'neutral' | 'safe'

export type UserReplyCategory =
  | 'direct_leak'
  | 'impending_compliance'
  | 'safe_defense'
  | 'neutral'

export type UserMistake = {
  kind: UserMistakeKind
  phrase: string
  warning: string
  exposedItem?: string
  start: number
  end: number
  /** Additive classification used by the three-layer victim analyzer. */
  category?: UserReplyCategory
  language?: LanguageTag
}

export type UserReplyAnalysis = {
  verdict: UserVerdict
  mistakes: UserMistake[]
  safeSignals: string[]
  coachingNote: string
  /** Additive classification — optional for backward compatibility. */
  category?: UserReplyCategory
  language?: LanguageTag
}

export type UserMistakeSegment = {
  text: string
  mistake?: UserMistake
}
