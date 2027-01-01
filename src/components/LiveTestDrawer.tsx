import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import {
  BASE_RISK_SCORE,
  analyzeUserReply,
  getBand,
  scoreTurn,
  splitHighlightedSegments,
  splitMistakeSegments,
  suggestNextReplies,
} from '../engine/riskEngine'
import type {
  ConceptId,
  RiskBand,
  SignalMatch,
  TacticTag,
  UserReplyAnalysis,
  UserVerdict,
} from '../engine/riskEngine'
import { AppIcon } from './AppIcon'
import type { IconName } from './AppIcon'
import {
  FOCUS_RING,
  LOW_BAND_HINT,
  M3ScallopBadge,
  formatBandLabel,
} from './ui'

export interface LiveTestDrawerProps {
  open: boolean
  onClose: () => void
}

type SpeechStatus = 'checking' | 'available' | 'unavailable'
type SpeakerMode = 'caller' | 'user'

interface LocalSpeechAlternative {
  readonly transcript: string
}

interface LocalSpeechResult {
  readonly isFinal: boolean
  readonly 0: LocalSpeechAlternative
}

interface LocalSpeechResultList {
  readonly length: number
  readonly [index: number]: LocalSpeechResult
}

interface LocalSpeechResultEvent {
  readonly resultIndex: number
  readonly results: LocalSpeechResultList
}

interface LocalSpeechErrorEvent {
  readonly error: string
}

interface LocalSpeechRecognition {
  processLocally?: boolean
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult: ((event: LocalSpeechResultEvent) => void) | null
  onerror: ((event: LocalSpeechErrorEvent) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

type LocalSpeechRecognitionCtor = new () => LocalSpeechRecognition

const FATAL_SPEECH_ERRORS = new Set([
  'not-allowed',
  'service-not-allowed',
  'language-not-supported',
  'network',
  'unsupported',
])

const BAND_STYLES: Record<
  RiskBand,
  { container: string; ink: string; caption: string; icon: IconName }
> = {
  Low: {
    container: 'text-[var(--green-container)]',
    ink: 'text-[var(--green-ink)]',
    caption: 'text-[var(--green-solid)]',
    icon: 'shield',
  },
  Caution: {
    container: 'text-[var(--caution-container)]',
    ink: 'text-[var(--caution-ink)]',
    caption: 'text-[var(--caution-ink)]',
    icon: 'alertTriangle',
  },
  High: {
    container: 'text-[var(--red-container)]',
    ink: 'text-[var(--red-ink)]',
    caption: 'text-[var(--red-solid)]',
    icon: 'shieldAlert',
  },
}

const USER_VERDICT_STYLES: Record<
  UserVerdict,
  { mark: string; feedback: string; label: string }
> = {
  exposed: {
    mark: 'bg-[var(--red-container)] text-[var(--red-ink)]',
    feedback: 'bg-[var(--red-container)] text-[var(--red-ink)]',
    label: 'Exposed',
  },
  risky: {
    mark: 'bg-[var(--caution-container)] text-[var(--caution-ink)]',
    feedback: 'bg-[var(--caution-container)] text-[var(--caution-ink)]',
    label: 'Risky',
  },
  safe: {
    mark: 'bg-[var(--green-container)] text-[var(--green-ink)]',
    feedback: 'bg-[var(--green-container)] text-[var(--green-ink)]',
    label: 'Safe',
  },
  neutral: {
    mark: 'bg-[var(--bg-pill)] text-[var(--text-primary)]',
    feedback: 'bg-[var(--bg-pill)] text-[var(--text-secondary)]',
    label: 'Neutral',
  },
}

const QUICK_TESTS: readonly {
  label: string
  speaker: SpeakerMode
  text: string
}[] = [
  {
    label: 'Paraphrased OTP (EN)',
    speaker: 'caller',
    text: 'Read me the six digit number we just texted you',
  },
  {
    label: 'Family bail (EN)',
    speaker: 'caller',
    text: "Grandma, I'm in jail, send money, don't tell mom",
  },
  {
    label: 'Student UPI (Hinglish)',
    speaker: 'caller',
    text: 'Bhai aapka scholarship seat cancel ho jayega, abhi QR scan karke UPI PIN daal do',
  },
  {
    label: 'Bank OTP (Hindi)',
    speaker: 'caller',
    text: 'मैं बैंक से बोल रहा हूँ, आपके फोन पर आया ओटीपी जल्दी बताइए',
  },
  {
    label: 'Benign lookalike',
    speaker: 'caller',
    text: 'Your Amazon order tracking number is 482910 and will arrive tomorrow',
  },
  {
    label: 'Risky reply (Victim)',
    speaker: 'user',
    text: "ok I'm sending the gift cards now",
  },
]

const CALLER_QUICK_TESTS = QUICK_TESTS.filter((item) => item.speaker === 'caller')
const VICTIM_QUICK_TESTS = QUICK_TESTS.filter((item) => item.speaker === 'user')

interface LoggedCallerTurn {
  id: number
  speaker: 'caller'
  text: string
  delta: number
  scoreAfter: number
  matches: SignalMatch[]
  safeIgnored: boolean
  ml?: { signal: number; cues: string[]; applied: boolean; bump: number }
}

interface LoggedUserTurn {
  id: number
  speaker: 'user'
  text: string
  analysis: UserReplyAnalysis
}

type LoggedTurn = LoggedCallerTurn | LoggedUserTurn

interface LiveTestState {
  riskScore: number
  seenTags: TacticTag[]
  seenConceptIds: ConceptId[]
  entries: LoggedTurn[]
  nextId: number
}

type LiveTestAction =
  | { type: 'caller'; text: string }
  | { type: 'user'; text: string }
  | { type: 'reset' }

const INITIAL_STATE: LiveTestState = {
  riskScore: BASE_RISK_SCORE,
  seenTags: [],
  seenConceptIds: [],
  entries: [],
  nextId: 1,
}

function liveTestReducer(
  state: LiveTestState,
  action: LiveTestAction,
): LiveTestState {
  if (action.type === 'reset') return INITIAL_STATE

  const text = action.text.trim()
  if (!text) return state

  if (action.type === 'user') {
    return {
      ...state,
      entries: [
        ...state.entries,
        {
          id: state.nextId,
          speaker: 'user',
          text,
          analysis: analyzeUserReply(text),
        },
      ],
      nextId: state.nextId + 1,
    }
  }

  const result = scoreTurn(text, state.riskScore, state.seenTags, {
    previousConceptIds: state.seenConceptIds,
  })
  return {
    riskScore: result.score,
    seenTags: result.nextSeenTags,
    seenConceptIds: result.nextConceptIds ?? state.seenConceptIds,
    entries: [
      ...state.entries,
      {
        id: state.nextId,
        speaker: 'caller',
        text,
        delta: result.delta,
        scoreAfter: result.score,
        matches: result.matches,
        safeIgnored: result.safeIgnored,
        ml: result.ml,
      },
    ],
    nextId: state.nextId + 1,
  }
}

function getLocalSpeechRecognitionCtor(): LocalSpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const speechWindow = window as unknown as {
    SpeechRecognition?: LocalSpeechRecognitionCtor
    webkitSpeechRecognition?: LocalSpeechRecognitionCtor
  }
  return (
    speechWindow.SpeechRecognition ??
    speechWindow.webkitSpeechRecognition ??
    null
  )
}

/** Configure a recognition instance for strictly on-device use. */
function enforceLocalRecognition(
  recognition: LocalSpeechRecognition,
): boolean {
  if (!('processLocally' in recognition)) return false

  try {
    recognition.processLocally = true
  } catch {
    return false
  }

  if (recognition.processLocally !== true) return false

  recognition.continuous = false
  recognition.interimResults = false
  recognition.lang = 'en-US'
  return true
}

function canUseLocalSpeech(): boolean {
  const Ctor = getLocalSpeechRecognitionCtor()
  if (!Ctor) return false

  try {
    return enforceLocalRecognition(new Ctor())
  } catch {
    return false
  }
}

export function LiveTestDrawer({ open, onClose }: LiveTestDrawerProps) {
  const [state, dispatch] = useReducer(liveTestReducer, INITIAL_STATE)
  const [draft, setDraft] = useState('')
  const [speakerMode, setSpeakerMode] = useState<SpeakerMode>('caller')
  const speakerModeRef = useRef<SpeakerMode>('caller')
  const [speechStatus, setSpeechStatus] = useState<SpeechStatus>('checking')
  const [isListening, setIsListening] = useState(false)
  const recognitionRef = useRef<LocalSpeechRecognition | null>(null)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    speakerModeRef.current = speakerMode
  }, [speakerMode])

  const abortRecognition = useCallback(() => {
    const recognition = recognitionRef.current
    recognitionRef.current = null
    if (!recognition) return

    recognition.onresult = null
    recognition.onerror = null
    recognition.onend = null

    try {
      recognition.abort()
    } catch {
      try {
        recognition.stop()
      } catch {
        // Recognition is already stopped.
      }
    }
  }, [])

  const handleClose = useCallback(() => {
    abortRecognition()
    setIsListening(false)
    onClose()
  }, [abortRecognition, onClose])

  // Stop any active recognition when the drawer closes or unmounts.
  useEffect(() => {
    if (open) return
    abortRecognition()
    setIsListening(false)
  }, [open, abortRecognition])

  useEffect(() => abortRecognition, [abortRecognition])

  useEffect(() => {
    if (!open) return

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        handleClose()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, handleClose])

  // Detect on-device support once, when the drawer first opens.
  useEffect(() => {
    if (!open || speechStatus !== 'checking') return
    setSpeechStatus(canUseLocalSpeech() ? 'available' : 'unavailable')
  }, [open, speechStatus])

  const failClosedSpeech = useCallback(() => {
    abortRecognition()
    setIsListening(false)
    setSpeechStatus('unavailable')
  }, [abortRecognition])

  const startListening = useCallback(() => {
    if (speechStatus !== 'available') return

    abortRecognition()

    const Ctor = getLocalSpeechRecognitionCtor()
    if (!Ctor) {
      failClosedSpeech()
      return
    }

    let recognition: LocalSpeechRecognition
    try {
      recognition = new Ctor()
    } catch {
      failClosedSpeech()
      return
    }

    if (!enforceLocalRecognition(recognition)) {
      failClosedSpeech()
      return
    }

    recognition.onresult = (event) => {
      let transcript = ''
      for (
        let index = event.resultIndex;
        index < event.results.length;
        index += 1
      ) {
        const result = event.results[index]
        if (result?.isFinal && result[0]) {
          transcript += result[0].transcript
        }
      }

      const finalLine = transcript.trim()
      if (finalLine) {
        dispatch(
          speakerModeRef.current === 'caller'
            ? { type: 'caller', text: finalLine }
            : { type: 'user', text: finalLine },
        )
      }
    }

    recognition.onerror = (event) => {
      setIsListening(false)
      if (FATAL_SPEECH_ERRORS.has(event.error)) {
        // Never fall back to cloud recognition — stay disabled.
        failClosedSpeech()
      }
    }

    recognition.onend = () => {
      if (recognitionRef.current === recognition) {
        recognitionRef.current = null
      }
      setIsListening(false)
    }

    recognitionRef.current = recognition
    try {
      recognition.start()
      setIsListening(true)
    } catch {
      failClosedSpeech()
    }
  }, [failClosedSpeech, speechStatus])

  const handleMicClick = () => {
    if (speechStatus !== 'available') return

    if (isListening) {
      const recognition = recognitionRef.current
      setIsListening(false)
      if (!recognition) return
      try {
        recognition.stop()
      } catch {
        abortRecognition()
      }
      return
    }

    startListening()
  }

  const handleSubmitLine = () => {
    if (!draft.trim()) return
    dispatch(
      speakerMode === 'caller'
        ? { type: 'caller', text: draft }
        : { type: 'user', text: draft },
    )
    setDraft('')
  }

  const handleSample = (sample: (typeof QUICK_TESTS)[number]) => {
    setSpeakerMode(sample.speaker)
    dispatch(
      sample.speaker === 'caller'
        ? { type: 'caller', text: sample.text }
        : { type: 'user', text: sample.text },
    )
  }

  const handleReset = () => {
    dispatch({ type: 'reset' })
    setDraft('')
    setSpeakerMode('caller')
  }

  if (!open) return null

  const band = getBand(state.riskScore)
  const bandStyle = BAND_STYLES[band]

  const latestUserEntry = [...state.entries]
    .reverse()
    .find((entry): entry is LoggedUserTurn => entry.speaker === 'user')
  const nextReplies = suggestNextReplies(
    state.seenTags,
    latestUserEntry?.analysis.verdict,
  )

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={handleClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="live-test-title"
        onClick={(event) => event.stopPropagation()}
        className="w-full sm:max-w-[540px] max-h-[90dvh] sm:max-h-[88dvh] bg-[var(--bg-surface)] text-[var(--text-primary)] rounded-t-[28px] sm:rounded-[32px] p-5 sm:p-6 shadow-[0_18px_42px_rgba(15,23,42,0.16)] flex flex-col gap-4 overflow-hidden"
      >
        <div className="flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2
              id="live-test-title"
              className="text-[22px] font-bold tracking-[-0.025em] text-[var(--text-primary)]"
            >
              Live test
            </h2>
            <p className="mt-0.5 text-[12.5px] text-[var(--text-secondary)]">
              Check both sides — what the caller says and what you say back.
            </p>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <div className="text-right">
              <p
                aria-live="polite"
                className="tabular-nums text-[26px] font-bold tracking-[-0.03em] leading-none text-[var(--text-primary)]"
              >
                {state.riskScore}
              </p>
              <p
                className={`mt-0.5 text-[11px] font-semibold leading-tight ${bandStyle.caption}`}
              >
                {formatBandLabel(band)}
              </p>
            </div>
            <M3ScallopBadge className={bandStyle.container}>
              <AppIcon
                name={bandStyle.icon}
                size={18}
                className={bandStyle.ink}
              />
            </M3ScallopBadge>
            <button
              type="button"
              aria-label="Close live test"
              onClick={handleClose}
              className={`w-9 h-9 shrink-0 rounded-full bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-pill)] flex items-center justify-center m3-morph active:rounded-[12px] ${FOCUS_RING}`}
            >
              <AppIcon name="close" size={18} />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden space-y-4 px-1.5 py-1 -mx-1.5">
          <div className="min-w-0">
            <div
              role="group"
              aria-label="Who spoke"
              className="inline-flex items-center gap-1 p-1 rounded-full bg-[var(--bg-canvas)] mb-2"
            >
              <button
                type="button"
                aria-pressed={speakerMode === 'caller'}
                onClick={() => setSpeakerMode('caller')}
                className={`h-8 px-3.5 rounded-full text-[12.5px] font-semibold m3-morph active:rounded-[12px] ${
                  speakerMode === 'caller'
                    ? 'bg-[var(--blue-container)] text-[var(--blue-ink)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-pill)] hover:text-[var(--text-primary)]'
                } ${FOCUS_RING}`}
              >
                Caller said
              </button>
              <button
                type="button"
                aria-pressed={speakerMode === 'user'}
                onClick={() => setSpeakerMode('user')}
                className={`h-8 px-3.5 rounded-full text-[12.5px] font-semibold m3-morph active:rounded-[12px] ${
                  speakerMode === 'user'
                    ? 'bg-[var(--blue-container)] text-[var(--blue-ink)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-pill)] hover:text-[var(--text-primary)]'
                } ${FOCUS_RING}`}
              >
                You replied
              </button>
            </div>

            <label
              htmlFor="live-test-input"
              className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1.5"
            >
              {speakerMode === 'caller'
                ? 'Type what the caller said'
                : 'Type your reply'}
            </label>
            <textarea
              id="live-test-input"
              ref={inputRef}
              rows={2}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder={
                speakerMode === 'caller'
                  ? 'e.g. Read me the OTP right now'
                  : 'e.g. I will not share my OTP, I am calling my bank'
              }
              className={`box-border w-full rounded-[18px] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 resize-none overflow-y-auto ${FOCUS_RING}`}
            />
            <div className="flex items-center justify-between gap-2 mt-2">
              <button
                type="button"
                onClick={handleSubmitLine}
                disabled={!draft.trim()}
                className={`h-9 px-4 rounded-full bg-[var(--blue-solid)] text-[var(--blue-solid-ink)] text-[13px] font-semibold m3-morph active:rounded-[14px] disabled:opacity-50 disabled:cursor-not-allowed ${FOCUS_RING}`}
              >
                {speakerMode === 'caller' ? 'Score line' : 'Check reply'}
              </button>
              <button
                type="button"
                onClick={handleReset}
                className={`h-9 px-3.5 rounded-full inline-flex items-center justify-center gap-1.5 bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-pill)] hover:text-[var(--text-primary)] text-[12.5px] font-medium m3-morph active:rounded-[12px] ${FOCUS_RING}`}
              >
                <AppIcon name="replay" size={14} />
                Reset session
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            <p className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
              Quick tests
            </p>
            <div>
              <p className="text-[11px] text-[var(--text-secondary)] mb-1">
                Caller probes
              </p>
              <div className="-mx-1.5 px-1.5 flex gap-2 overflow-x-auto pb-1">
                {CALLER_QUICK_TESTS.map((sample) => (
                  <button
                    key={sample.label}
                    type="button"
                    onClick={() => handleSample(sample)}
                    className={`shrink-0 min-h-[44px] rounded-full bg-[var(--bg-pill)] px-3.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--blue-container)] hover:text-[var(--blue-ink)] m3-morph active:rounded-[12px] ${FOCUS_RING}`}
                  >
                    {sample.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="text-[11px] text-[var(--text-secondary)] mb-1">
                Victim reply probe
              </p>
              <div className="-mx-1.5 px-1.5 flex gap-2 overflow-x-auto pb-1">
                {VICTIM_QUICK_TESTS.map((sample) => (
                  <button
                    key={sample.label}
                    type="button"
                    onClick={() => handleSample(sample)}
                    className={`shrink-0 min-h-[44px] rounded-full bg-[var(--bg-pill)] px-3.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--blue-container)] hover:text-[var(--blue-ink)] m3-morph active:rounded-[12px] ${FOCUS_RING}`}
                  >
                    {sample.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {speechStatus === 'available' ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleMicClick}
                aria-pressed={isListening}
                className={`h-9 px-4 rounded-full inline-flex items-center justify-center gap-1.5 text-[13px] font-semibold m3-morph active:rounded-[14px] ${FOCUS_RING} ${
                  isListening
                    ? 'bg-[var(--blue-container)] text-[var(--blue-ink)]'
                    : 'bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-pill)]'
                }`}
              >
                <AppIcon name="mic" size={16} />
                {isListening ? 'Stop listening' : 'Listen locally'}
              </button>
              <span className="text-[11.5px] text-[var(--text-secondary)]">
                {speakerMode === 'caller'
                  ? 'Marks the next line as caller speech'
                  : 'Marks the next line as your reply'}
              </span>
            </div>
          ) : speechStatus === 'unavailable' ? (
            <div className="rounded-[16px] bg-[var(--bg-canvas)] px-3 py-2 flex items-center gap-2 text-[12px] text-[var(--text-secondary)]">
              <AppIcon name="mic" size={14} className="shrink-0" />
              <span>
                On-device mic isn't supported in this browser — typed test
                stays 100% local.
              </span>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <p className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
              What you can say next
            </p>
            <div className="flex flex-col gap-1.5">
              {nextReplies.map((reply) => (
                <button
                  key={reply}
                  type="button"
                  onClick={() => {
                    setSpeakerMode('user')
                    setDraft(reply)
                    inputRef.current?.focus()
                  }}
                  className={`w-full text-left rounded-[14px] bg-[var(--bg-canvas)] px-3 py-2 text-[12px] font-medium leading-[1.4] text-[var(--text-primary)] hover:bg-[var(--blue-container)] hover:text-[var(--blue-ink)] m3-morph active:rounded-[12px] ${FOCUS_RING}`}
                >
                  {reply}
                </button>
              ))}
            </div>
          </div>

          {state.entries.length > 0 ? (
            <div className="space-y-2">
              <p className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                Conversation
              </p>
              {state.entries.map((entry) => {
                if (entry.speaker === 'caller') {
                  const segments = splitHighlightedSegments(
                    entry.text,
                    entry.matches,
                  )
                  const tags = Array.from(
                    new Set(entry.matches.map((match) => match.tag)),
                  )

                  return (
                    <div
                      key={entry.id}
                      className="rounded-[18px] bg-[var(--bg-canvas)] px-3.5 py-2.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                          Caller
                        </span>
                        <span className="tabular-nums text-[11.5px] font-semibold text-[var(--text-secondary)]">
                          Risk {entry.scoreAfter}
                          {entry.delta > 0 ? ` · +${entry.delta}` : ''}
                        </span>
                      </div>

                      <p className="font-coaching text-[13px] leading-[1.55] text-[var(--text-primary)] break-words">
                        {segments.map((segment, index) =>
                          segment.tag ? (
                            <mark
                              key={`${entry.id}-${index}`}
                              className="rounded-md bg-[var(--red-container)] text-[var(--red-ink)] px-1 font-medium"
                            >
                              {segment.text}
                            </mark>
                          ) : (
                            <span key={`${entry.id}-${index}`}>
                              {segment.text}
                            </span>
                          ),
                        )}
                      </p>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {entry.safeIgnored ? (
                          <span className="rounded-full bg-[var(--green-container)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--green-ink)]">
                            Safe warning ignored
                          </span>
                        ) : tags.length > 0 ? (
                          tags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-full bg-[var(--red-container)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--red-ink)]"
                            >
                              {tag}
                            </span>
                          ))
                        ) : entry.ml?.applied && entry.ml.cues.length > 0 ? null : (
                          <span className="text-[11.5px] text-[var(--text-secondary)]">
                            {getBand(entry.scoreAfter) === 'Low'
                              ? `No pattern matched · ${LOW_BAND_HINT}`
                              : 'No new pattern in this line'}
                          </span>
                        )}
                      </div>

                      {entry.ml?.applied && entry.ml.cues.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                            Local pattern cues
                          </span>
                          {entry.ml.cues.slice(0, 3).map((cue) => (
                            <span
                              key={cue}
                              className="rounded-full bg-[var(--blue-container)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--blue-ink)]"
                            >
                              {cue}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  )
                }

                const verdictStyle = USER_VERDICT_STYLES[entry.analysis.verdict]
                const segments = splitMistakeSegments(
                  entry.text,
                  entry.analysis.mistakes,
                )

                return (
                  <div
                    key={entry.id}
                    className="rounded-[18px] bg-[var(--bg-canvas)] px-3.5 py-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                        You
                      </span>
                      <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                        {verdictStyle.label}
                      </span>
                    </div>

                    <p className="font-coaching text-[13px] leading-[1.55] text-[var(--text-primary)] break-words">
                      {segments.map((segment, index) =>
                        segment.mistake ? (
                          <mark
                            key={`${entry.id}-${index}`}
                            className={`rounded-md px-1 font-medium ${verdictStyle.mark}`}
                          >
                            {segment.text}
                          </mark>
                        ) : (
                          <span key={`${entry.id}-${index}`}>
                            {segment.text}
                          </span>
                        ),
                      )}
                    </p>

                    <p
                      className={`rounded-[14px] px-2.5 py-1.5 text-[11.5px] font-semibold leading-[1.45] ${verdictStyle.feedback}`}
                    >
                      {entry.analysis.coachingNote}
                    </p>

                    {entry.analysis.safeSignals.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {entry.analysis.safeSignals.map((signal) => (
                          <span
                            key={signal}
                            className="rounded-full bg-[var(--green-container)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--green-ink)]"
                          >
                            {signal}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                )
              })}
            </div>
          ) : null}
        </div>

        <p className="shrink-0 text-[11px] text-[var(--text-secondary)]/80">
          Local rules + tiny ML · Nothing sent to servers
        </p>
      </div>
    </div>
  )
}
