import { useEffect, useRef, useState } from 'react'
import { REPORTING_LINKS } from '../config/app'
import {
  getBand,
  splitHighlightedSegments,
  splitMistakeSegments,
} from '../engine/riskEngine'
import type { RiskBand, SignalMatch } from '../engine/riskEngine'
import type { PublicChoice, Scenario, ScenarioTurn } from '../data/scenarios'
import { getPostCallVerdict } from './PhoneStage'
import type {
  CallStatus,
  ConsentState,
  TranscriptMatch,
  UserReplyRecord,
} from './PhoneStage'
import { AppIcon } from './AppIcon'
import type { IconName } from './AppIcon'
import {
  FOCUS_RING,
  LOW_BAND_HINT,
  M3ScallopBadge,
  formatBandLabel,
  getStackRadius,
} from './ui'

export interface CoachingPanelProps {
  scenario: Scenario
  currentTurn: ScenarioTurn
  callStatus: CallStatus
  consentState: ConsentState
  riskScore: number
  matches: SignalMatch[]
  mlCues?: string[]
  mlApplied?: boolean
  choices: PublicChoice[]
  mobilePreview: boolean
  allMatches?: TranscriptMatch[]
  visitedTurnIds?: string[]
  exposedItems?: string[]
  userReplies?: UserReplyRecord[]
  lastOutcomeNote?: string
  endedSafely?: boolean
  onStartCall: () => void
  onSelectChoice: (choiceId: string) => void
  onSubmitCustomReply: (text: string) => void
  onEndCall: () => void
  onConsentKnown: () => void
  onConsentAnalyze: () => void
  onResumeProtection: () => void
  onToggleMobilePreview: () => void
}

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

export function CoachingPanel({
  scenario,
  currentTurn,
  callStatus,
  consentState,
  riskScore,
  matches,
  mlCues = [],
  mlApplied = false,
  choices,
  mobilePreview,
  allMatches,
  visitedTurnIds,
  exposedItems = [],
  userReplies = [],
  lastOutcomeNote,
  endedSafely,
  onStartCall,
  onSelectChoice,
  onSubmitCustomReply,
  onEndCall,
  onConsentKnown,
  onConsentAnalyze,
  onResumeProtection,
  onToggleMobilePreview,
}: CoachingPanelProps) {
  const [confirmKnownOpen, setConfirmKnownOpen] = useState(false)
  const [customOpen, setCustomOpen] = useState(false)
  const [customDraft, setCustomDraft] = useState('')
  const customReplyRef = useRef<HTMLDivElement | null>(null)
  const band = getBand(riskScore)
  const isHighRisk = riskScore >= 65
  const bandStyle = BAND_STYLES[band]
  const isAnalyzing =
    callStatus === 'active' && consentState === 'analyzing'

  useEffect(() => {
    setConfirmKnownOpen(false)
    setCustomOpen(false)
    setCustomDraft('')
  }, [currentTurn.id, consentState, riskScore])

  useEffect(() => {
    if (!customOpen) return
    const node = customReplyRef.current
    if (!node) return
    const reduceMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches
    node.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
      block: 'nearest',
    })
  }, [customOpen])

  const handleKnownClick = () => {
    if (isHighRisk) {
      setConfirmKnownOpen(true)
      return
    }
    onConsentKnown()
  }

  const handleConfirmKnown = () => {
    setConfirmKnownOpen(false)
    onConsentKnown()
  }

  const verdict = getPostCallVerdict(
    riskScore,
    exposedItems,
    endedSafely,
    lastOutcomeNote,
  )

  const visitedIds =
    visitedTurnIds && visitedTurnIds.length > 0
      ? visitedTurnIds
      : [currentTurn.id]

  const visitedTurns = visitedIds
    .map((turnId) => scenario.turns.find((turn) => turn.id === turnId))
    .filter((turn): turn is ScenarioTurn => Boolean(turn))

  const getMatchesForTurn = (turnId: string): SignalMatch[] =>
    allMatches
      ? allMatches.filter((match) => match.turnId === turnId)
      : turnId === currentTurn.id
        ? matches
        : []

  const slippedReplies = userReplies.filter(
    (reply) => reply.analysis.mistakes.length > 0,
  )
  const safeReplies = userReplies.filter(
    (reply) => reply.analysis.verdict === 'safe',
  )

  return (
    <aside
      aria-label="What to do"
      className="relative h-full w-full min-h-0 flex flex-col"
    >
      <div className="flex items-center justify-between gap-4 pb-5 shrink-0">
        <div className="min-w-0">
          <h2 className="text-[26px] font-bold tracking-[-0.03em] leading-none text-[var(--text-primary)]">
            What to do
          </h2>
          <p className="mt-1.5 text-[12.5px] font-medium text-[var(--text-secondary)] tabular-nums">
            Turn {currentTurn.turnNumber} of {scenario.turns.length}
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="text-right">
            <p
              aria-live="polite"
              className="text-[34px] font-bold tracking-[-0.04em] leading-none tabular-nums text-[var(--text-primary)]"
            >
              {riskScore}
            </p>
            <p className={`text-[11.5px] font-semibold mt-0.5 leading-tight ${bandStyle.caption}`}>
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
        </div>
      </div>

      <div
        className={`flex-1 min-h-0 overflow-y-auto flex flex-col gap-5 px-1.5 pt-1 pb-4 ${
          callStatus === 'ended' ? '' : 'justify-center'
        }`}
      >
        {callStatus === 'ended' ? (
          <div className="space-y-4">
            <div className="flex items-start gap-3.5">
              <M3ScallopBadge className={verdict.container}>
                <AppIcon
                  name={verdict.icon}
                  size={18}
                  className={verdict.ink}
                />
              </M3ScallopBadge>
              <div className="min-w-0 pt-0.5">
                <h3 className="text-[21px] font-bold tracking-[-0.025em] leading-tight text-[var(--text-primary)]">
                  {verdict.title}
                </h3>
                <p className="mt-1 font-coaching text-[13px] leading-[1.5] text-[var(--text-secondary)]">
                  {verdict.summary}
                </p>
              </div>
            </div>

            {exposedItems.length > 0 ? (
              <div className="rounded-[18px] bg-[var(--red-container)] text-[var(--red-ink)] px-3.5 py-2.5 text-[12.5px]">
                <p className="font-semibold">Info you shared</p>
                <ul className="mt-1 list-disc pl-4 space-y-0.5 font-coaching">
                  {exposedItems.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {slippedReplies.length > 0 ? (
              <div className="rounded-[18px] bg-[var(--red-container)] text-[var(--red-ink)] px-3.5 py-2.5 text-[12.5px]">
                <p className="font-semibold">Where you slipped</p>
                <div className="mt-1.5 space-y-2">
                  {slippedReplies.map((reply) => (
                    <div key={reply.id} className="space-y-0.5">
                      <p className="font-coaching text-[13px] leading-[1.5]">
                        {splitMistakeSegments(
                          reply.text,
                          reply.analysis.mistakes,
                        ).map((segment, index) =>
                          segment.mistake ? (
                            <mark
                              key={`${reply.id}-${index}`}
                              className="rounded-md bg-[var(--bg-surface)] text-[var(--red-ink)] px-1 font-medium"
                            >
                              {segment.text}
                            </mark>
                          ) : (
                            <span key={`${reply.id}-${index}`}>
                              {segment.text}
                            </span>
                          ),
                        )}
                      </p>
                      <p className="font-coaching text-[12px] leading-[1.45] opacity-90">
                        {reply.analysis.mistakes
                          .map((mistake) => mistake.warning)
                          .join(' ')}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {safeReplies.length > 0 ? (
              <div className="rounded-[18px] bg-[var(--green-container)] text-[var(--green-ink)] px-3.5 py-2.5 text-[12.5px]">
                <p className="font-semibold">Good pushback</p>
                <div className="mt-1.5 space-y-1.5">
                  {safeReplies.map((reply) => (
                    <div key={reply.id} className="space-y-0.5">
                      <p className="font-coaching text-[13px] leading-[1.5]">
                        “{reply.text}”
                      </p>
                      <p className="font-coaching text-[12px] leading-[1.45] opacity-90">
                        {reply.analysis.coachingNote}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="space-y-2.5">
              <p className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                Call transcript
              </p>
              <div className="space-y-3">
                {visitedTurns.map((turn) => (
                  <div key={turn.id} className="space-y-1.5">
                    <div className="space-y-1">
                      <p className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                        {turn.speakerName}
                      </p>
                      <p className="font-coaching text-[13px] leading-[1.55] text-[var(--text-primary)]">
                        {splitHighlightedSegments(
                          turn.transcript,
                          getMatchesForTurn(turn.id),
                        ).map((segment, index) =>
                          segment.tag ? (
                            <mark
                              key={`${turn.id}-${index}`}
                              className="rounded-md bg-[var(--red-container)] text-[var(--red-ink)] px-1 font-medium"
                            >
                              {segment.text}
                            </mark>
                          ) : (
                            <span key={`${turn.id}-${index}`}>
                              {segment.text}
                            </span>
                          ),
                        )}
                      </p>
                    </div>

                    {userReplies
                      .filter((reply) => reply.turnId === turn.id)
                      .map((reply) => (
                        <div key={reply.id} className="space-y-1">
                          <p className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                            You
                          </p>
                          <p className="font-coaching text-[13px] leading-[1.55] text-[var(--text-primary)]">
                            {splitMistakeSegments(
                              reply.text,
                              reply.analysis.mistakes,
                            ).map((segment, index) =>
                              segment.mistake ? (
                                <mark
                                  key={`${reply.id}-${index}`}
                                  className="rounded-md bg-[var(--red-container)] text-[var(--red-ink)] px-1 font-medium"
                                >
                                  {segment.text}
                                </mark>
                              ) : (
                                <span key={`${reply.id}-${index}`}>
                                  {segment.text}
                                </span>
                              ),
                            )}
                          </p>
                        </div>
                      ))}
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                Report it
              </p>
              <div className="flex flex-wrap gap-2">
                <a
                  href={REPORTING_LINKS.us.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`h-9 px-3.5 rounded-full m3-morph active:rounded-[14px] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--blue-container)] hover:text-[var(--blue-ink)] text-[12px] font-semibold inline-flex items-center ${FOCUS_RING}`}
                >
                  US: reportfraud.ftc.gov
                </a>
                <a
                  href={REPORTING_LINKS.india.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`h-9 px-3.5 rounded-full m3-morph active:rounded-[14px] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--blue-container)] hover:text-[var(--blue-ink)] text-[12px] font-semibold inline-flex items-center ${FOCUS_RING}`}
                >
                  India: 1930 · cybercrime.gov.in
                </a>
              </div>
            </div>

            <button
              type="button"
              onClick={onStartCall}
              className={`h-10 px-5 rounded-full m3-morph active:rounded-[14px] bg-[var(--blue-solid)] text-[var(--blue-solid-ink)] text-[13px] font-semibold inline-flex items-center justify-center gap-2 hover:brightness-95 cursor-pointer ${FOCUS_RING}`}
            >
              <AppIcon name="replay" size={15} />
              Start again
            </button>
          </div>
        ) : callStatus === 'idle' ? (
          <div className="rounded-[24px] bg-[var(--bg-canvas)] p-5">
            <p className="text-[14.5px] leading-relaxed text-[var(--text-secondary)]">
              Answer the simulated call to see live coaching.
            </p>
          </div>
        ) : consentState === 'known' ? (
          <div className="rounded-[24px] bg-[var(--bg-canvas)] p-5 space-y-3">
            <p className="text-[16px] font-semibold text-[var(--text-primary)]">
              Local analysis is off for this caller.
            </p>
            <button
              type="button"
              onClick={onResumeProtection}
              className={`min-h-[44px] px-4 rounded-full m3-morph active:rounded-[14px] bg-[var(--blue-container)] text-[var(--blue-ink)] text-[14px] font-semibold inline-flex items-center justify-center hover:brightness-95 cursor-pointer ${FOCUS_RING}`}
            >
              Turn protection back on
            </button>
          </div>
        ) : consentState === 'pending' ? (
          <div className="rounded-[24px] bg-[var(--bg-canvas)] p-5 space-y-3">
            <h3 className="text-[18px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Check this call on your device?
            </h3>
            <p className="font-coaching text-[14px] leading-relaxed text-[var(--text-secondary)]">
              Scripted call audio, local rules + tiny ML scoring. No audio or
              text is sent to our servers.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onConsentAnalyze}
                className={`min-h-[44px] px-5 rounded-full m3-morph active:rounded-[14px] bg-[var(--blue-solid)] text-[var(--blue-solid-ink)] text-[13.5px] font-semibold inline-flex items-center justify-center hover:brightness-95 cursor-pointer ${FOCUS_RING}`}
              >
                No, analyze call
              </button>
              <button
                type="button"
                onClick={onConsentKnown}
                className={`min-h-[44px] px-5 rounded-full m3-morph active:rounded-[14px] bg-[var(--bg-surface)] text-[var(--text-primary)] text-[13.5px] font-medium inline-flex items-center justify-center hover:bg-[var(--bg-pill)] cursor-pointer ${FOCUS_RING}`}
              >
                Yes, I know them
              </button>
            </div>
          </div>
        ) : consentState === 'analyzing' ? (
          <>
            <div className="space-y-2.5">
              <div
                aria-live="polite"
                className="flex flex-wrap items-center gap-1.5"
              >
                <span className="text-[11.5px] font-semibold text-[var(--text-secondary)] mr-0.5">
                  Flagged
                </span>
                {matches.length === 0 ? (
                  <span className="text-[12px] text-[var(--text-secondary)]">
                    None yet
                  </span>
                ) : (
                  matches.map((match, index) => (
                    <span
                      key={`${match.start}-${match.end}-${match.tag}-${index}`}
                      className="inline-flex items-center gap-1 rounded-full bg-[var(--red-container)] text-[var(--red-ink)] px-2.5 py-0.5 text-[12px] font-semibold"
                    >
                      {match.phrase}
                      <span className="opacity-70 font-medium">
                        · {match.tag}
                      </span>
                    </span>
                  ))
                )}
              </div>

              {mlApplied && mlCues.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11.5px] font-semibold text-[var(--text-secondary)] mr-0.5">
                    Local pattern cues
                  </span>
                  {mlCues.slice(0, 3).map((cue) => (
                    <span
                      key={cue}
                      className="inline-flex items-center rounded-full bg-[var(--blue-container)] text-[var(--blue-ink)] px-2.5 py-0.5 text-[11.5px] font-semibold"
                    >
                      {cue}
                    </span>
                  ))}
                </div>
              ) : null}

              {band === 'Low' ? (
                <p className="text-[11.5px] text-[var(--text-secondary)]">
                  {LOW_BAND_HINT}
                </p>
              ) : null}

              <p className="font-coaching text-[13.5px] leading-[1.55] text-[var(--text-secondary)] max-w-[54ch]">
                {currentTurn.coachingTip}
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                Say next
              </p>
              <div className="flex flex-col gap-[4px]">
                {choices.map((choice, index) => (
                  <button
                    key={choice.id}
                    type="button"
                    onClick={() => onSelectChoice(choice.id)}
                    className={`group w-full min-h-[46px] px-4 py-2.5 ${getStackRadius(index, choices.length)} m3-morph hover:rounded-[18px] active:rounded-[14px] active:scale-[0.99] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--blue-container)] hover:text-[var(--blue-ink)] text-left flex items-center justify-between gap-3 cursor-pointer ${FOCUS_RING}`}
                  >
                    <span className="font-coaching text-[13.5px] font-semibold leading-[1.35]">
                      {choice.text}
                    </span>
                    <span className="w-6 h-6 rounded-full shrink-0 bg-[var(--bg-surface)] text-[var(--text-secondary)] group-hover:bg-[var(--blue-solid)] group-hover:text-[var(--blue-solid-ink)] transition-colors flex items-center justify-center">
                      <svg
                        width="12"
                        height="12"
                        viewBox="0 0 14 14"
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M2.5 7H11.5M8 3.5L11.5 7L8 10.5"
                          stroke="currentColor"
                          strokeWidth="1.6"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </span>
                  </button>
                ))}
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setCustomOpen((open) => !open)}
                  aria-expanded={customOpen}
                  className={`h-8 px-3 rounded-full bg-[var(--bg-pill)] text-[var(--text-secondary)] hover:bg-[var(--blue-container)] hover:text-[var(--blue-ink)] text-[11.5px] font-semibold m3-morph active:rounded-[12px] ${FOCUS_RING}`}
                >
                  Or type your own reply
                </button>

                {customOpen ? (
                  <div ref={customReplyRef} className="mt-2 space-y-2 py-1.5">
                    <textarea
                      rows={2}
                      value={customDraft}
                      onChange={(event) => setCustomDraft(event.target.value)}
                      aria-label="Type your own reply"
                      placeholder="Type what you would say..."
                      className={`box-border w-full rounded-[18px] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 resize-none overflow-y-auto ${FOCUS_RING}`}
                    />
                    <button
                      type="button"
                      disabled={!customDraft.trim()}
                      onClick={() => {
                        const text = customDraft.trim()
                        if (!text) return
                        onSubmitCustomReply(text)
                        setCustomDraft('')
                        setCustomOpen(false)
                      }}
                      className={`h-9 px-4 rounded-full bg-[var(--blue-solid)] text-[var(--blue-solid-ink)] text-[12.5px] font-semibold m3-morph active:rounded-[14px] disabled:opacity-50 disabled:cursor-not-allowed ${FOCUS_RING}`}
                    >
                      Send reply
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          </>
        ) : null}
      </div>

      <div className="pt-5 mt-auto space-y-2.5 shrink-0">
        {isAnalyzing && confirmKnownOpen ? (
          <div
            role="group"
            aria-label="Confirm known person"
            aria-live="polite"
            className="rounded-[18px] bg-[var(--caution-container)] text-[var(--caution-ink)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12.5px]"
          >
            <span className="leading-[1.4]">
              This call shows multiple scam signals. Are you sure?
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleConfirmKnown}
                className={`min-h-[34px] px-3.5 rounded-full m3-morph active:rounded-[12px] bg-[var(--blue-solid)] text-[var(--blue-solid-ink)] text-[12.5px] font-medium hover:brightness-95 cursor-pointer ${FOCUS_RING}`}
              >
                Yes, mark safe
              </button>
              <button
                type="button"
                onClick={() => setConfirmKnownOpen(false)}
                className={`min-h-[34px] px-3.5 rounded-full m3-morph active:rounded-[12px] bg-[var(--bg-surface)] text-[var(--text-primary)] text-[12.5px] font-medium hover:brightness-95 cursor-pointer ${FOCUS_RING}`}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : null}

        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {isAnalyzing ? (
              <>
                <button
                  type="button"
                  onClick={onEndCall}
                  className={`h-9 px-4 rounded-full m3-morph active:rounded-[14px] text-[13px] font-semibold cursor-pointer ${
                    isHighRisk
                      ? 'bg-[var(--red-solid)] text-[var(--red-solid-ink)] hover:brightness-95'
                      : 'bg-[var(--red-container)] text-[var(--red-ink)] hover:brightness-95'
                  } ${FOCUS_RING}`}
                >
                  End call
                </button>
                {confirmKnownOpen ? null : (
                  <button
                    type="button"
                    onClick={handleKnownClick}
                    className={`h-9 px-4 rounded-full m3-morph active:rounded-[14px] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-pill)] hover:text-[var(--text-primary)] text-[13px] font-medium cursor-pointer ${FOCUS_RING}`}
                  >
                    Known person
                  </button>
                )}
              </>
            ) : null}
          </div>

          <button
            type="button"
            onClick={onToggleMobilePreview}
            aria-label="Switch to mobile preview"
            aria-pressed={mobilePreview}
            className={`hidden lg:inline-flex h-9 px-3.5 rounded-full m3-morph active:rounded-[14px] items-center gap-1.5 text-[12.5px] font-medium cursor-pointer ${
              mobilePreview
                ? 'bg-[var(--blue-container)] text-[var(--blue-ink)]'
                : 'bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-pill)]'
            } ${FOCUS_RING}`}
          >
            <AppIcon name="smartphone" size={15} />
            Mobile view
          </button>
        </div>

        <p className="text-[11px] text-[var(--text-secondary)]/80">
          Local rules + tiny ML · Nothing sent to servers
        </p>
      </div>
    </aside>
  )
}
