import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import {
  BASE_RISK_SCORE,
  getBand,
  scoreTurn,
  splitHighlightedSegments,
} from '../engine/riskEngine'
import type { RiskBand, SignalMatch, TacticTag } from '../engine/riskEngine'
import { AppIcon } from './AppIcon'
import type { IconName } from './AppIcon'
import { FOCUS_RING, M3ScallopBadge } from './ui'

export interface LiveTestDrawerProps {
  open: boolean
  onClose: () => void
}

type SpeechStatus = 'checking' | 'available' | 'unavailable'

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

const SAMPLE_LINES = [
  {
    label: 'Safe bank warning',
    text: 'Hi, this is your bank. Remember we will never ask for your OTP or PIN over the phone.',
  },
  {
    label: 'Safe parcel update',
    text: 'Your package is scheduled for delivery tomorrow between 2 PM and 5 PM. No action needed.',
  },
  {
    label: 'Urgent OTP scam',
    text: 'This is the fraud department. Your account will be frozen in 10 minutes—do not hang up and read me the 6-digit OTP right now.',
  },
  {
    label: 'Customs fee scam',
    text: 'Officer Khan from customs enforcement here. Stay on the line, keep this confidential, and pay the clearance fee via UPI immediately.',
  },
] as const

interface LoggedTurn {
  id: number
  text: string
  delta: number
  matches: SignalMatch[]
  safeIgnored: boolean
}

interface LiveTestState {
  riskScore: number
  seenTags: TacticTag[]
  entries: LoggedTurn[]
  nextId: number
}

type LiveTestAction = { type: 'score'; text: string } | { type: 'reset' }

const INITIAL_STATE: LiveTestState = {
  riskScore: BASE_RISK_SCORE,
  seenTags: [],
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

  const result = scoreTurn(text, state.riskScore, state.seenTags)
  return {
    riskScore: result.score,
    seenTags: result.nextSeenTags,
    entries: [
      ...state.entries,
      {
        id: state.nextId,
        text,
        delta: result.delta,
        matches: result.matches,
        safeIgnored: result.safeIgnored,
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
  const [speechStatus, setSpeechStatus] = useState<SpeechStatus>('checking')
  const [isListening, setIsListening] = useState(false)
  const recognitionRef = useRef<LocalSpeechRecognition | null>(null)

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
      if (finalLine) dispatch({ type: 'score', text: finalLine })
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

  const handleScoreLine = () => {
    if (!draft.trim()) return
    dispatch({ type: 'score', text: draft })
    setDraft('')
  }

  const handleReset = () => {
    dispatch({ type: 'reset' })
  }

  if (!open) return null

  const band = getBand(state.riskScore)
  const bandStyle = BAND_STYLES[band]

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
        className="w-full sm:max-w-[540px] max-h-[88dvh] bg-[var(--bg-surface)] text-[var(--text-primary)] rounded-t-[28px] sm:rounded-[32px] p-5 sm:p-6 shadow-[0_18px_42px_rgba(15,23,42,0.16)] flex flex-col gap-4 overflow-hidden"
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
              Test how local rules score any caller line.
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
                className={`mt-0.5 text-[11px] font-semibold ${bandStyle.caption}`}
              >
                {band} risk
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

        <div className="flex-1 min-h-0 overflow-y-auto space-y-4 px-1.5 py-1 -mx-1.5">
          <div>
            <label
              htmlFor="live-test-input"
              className="block text-[12px] font-semibold text-[var(--text-secondary)] mb-1.5"
            >
              Type what the caller said
            </label>
            <textarea
              id="live-test-input"
              rows={2}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="e.g. Read me the OTP right now"
              className={`box-border w-full rounded-[18px] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 resize-none overflow-y-auto ${FOCUS_RING}`}
            />
            <div className="flex items-center justify-between gap-2 mt-2">
              <button
                type="button"
                onClick={handleScoreLine}
                disabled={!draft.trim()}
                className={`h-9 px-4 rounded-full bg-[var(--blue-solid)] text-[var(--blue-solid-ink)] text-[13px] font-semibold m3-morph active:rounded-[14px] disabled:opacity-50 disabled:cursor-not-allowed ${FOCUS_RING}`}
              >
                Score line
              </button>
              <button
                type="button"
                onClick={handleReset}
                className={`h-9 px-3.5 rounded-full inline-flex items-center justify-center gap-1.5 bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-pill)] hover:text-[var(--text-primary)] text-[12.5px] font-medium m3-morph active:rounded-[12px] ${FOCUS_RING}`}
              >
                <AppIcon name="replay" size={14} />
                Reset
              </button>
            </div>
          </div>

          <div>
            <p className="text-[11.5px] font-semibold text-[var(--text-secondary)] mb-1.5">
              Try a sample
            </p>
            <div className="flex flex-wrap gap-2">
              {SAMPLE_LINES.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  onClick={() =>
                    dispatch({ type: 'score', text: sample.text })
                  }
                  className={`rounded-full bg-[var(--bg-canvas)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--blue-container)] hover:text-[var(--blue-ink)] m3-morph active:rounded-[12px] ${FOCUS_RING}`}
                >
                  {sample.label}
                </button>
              ))}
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

          {state.entries.length > 0 ? (
            <div className="space-y-2">
              {state.entries.map((entry) => {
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
                    <p className="font-coaching text-[13px] leading-[1.55] text-[var(--text-primary)]">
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
                      ) : (
                        <span className="text-[11.5px] text-[var(--text-secondary)]">
                          No risky signals
                        </span>
                      )}

                      {entry.delta > 0 ? (
                        <span className="ml-auto tabular-nums text-[11.5px] font-semibold text-[var(--text-secondary)]">
                          +{entry.delta}
                        </span>
                      ) : null}
                    </div>
                  </div>
                )
              })}
            </div>
          ) : null}
        </div>

        <p className="shrink-0 text-[11px] text-[var(--text-secondary)]/80">
          Local rules only · No audio or text sent to our servers
        </p>
      </div>
    </div>
  )
}
