/**
 * Deterministic local risk engine — public facade.
 *
 * Pure TypeScript: no network calls, no external dependencies, no randomness.
 * Existing function signatures, constants, and required result fields are
 * unchanged. Optional metadata (concepts, nextConceptIds, language, dampened,
 * category) is additive for callers that want it.
 */

export type {
  ConceptId,
  ConceptSignal,
  ConceptStrength,
  EngineContext,
  HighlightSegment,
  LanguageTag,
  RiskBand,
  SignalMatch,
  TacticTag,
  TurnScoreResult,
  UserMistake,
  UserMistakeKind,
  UserMistakeSegment,
  UserReplyAnalysis,
  UserReplyCategory,
  UserVerdict,
} from './types.ts'

export {
  BASE_RISK_SCORE,
  MAX_RISK_SCORE,
  getBand,
  scoreTurn,
  splitHighlightedSegments,
} from './callerEngine.ts'

export {
  analyzeUserReply,
  splitMistakeSegments,
  suggestNextReplies,
} from './userReply.ts'
