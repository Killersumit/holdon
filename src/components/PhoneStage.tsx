import { useEffect, useRef, useState } from 'react'
import { REPORTING_LINKS } from '../config/app'
import {
  getBand,
  splitHighlightedSegments,
  splitMistakeSegments,
} from '../engine/riskEngine'
import type {
  RiskBand,
  SignalMatch,
  TacticTag,
  UserReplyAnalysis,
} from '../engine/riskEngine'
import type { PublicChoice, Scenario, ScenarioTurn } from '../data/scenarios'
import type { AudioStatus } from '../hooks/useCallAudio'
import { AppIcon } from './AppIcon'
import type { IconName } from './AppIcon'
import { FOCUS_RING, M3ScallopBadge, getStackRadius } from './ui'

export type CallStatus = 'idle' | 'active' | 'ended'
export type ConsentState = 'pending' | 'analyzing' | 'known'

export type TranscriptMatch = SignalMatch & {
  turnId: string
  turnNumber: number
}

export interface UserReplyRecord {
  id: string
  turnId: string
  turnNumber: number
  text: string
  analysis: UserReplyAnalysis
}

export interface PhoneStageProps {
  scenario: Scenario
  currentTurn: ScenarioTurn
  callStatus: CallStatus
  consentState: ConsentState
  elapsedSeconds: number
  isMuted: boolean
  isSpeaking: boolean
  audioStatus?: AudioStatus
  showCaptions: boolean
  riskScore: number
  matches: SignalMatch[]
  choices: PublicChoice[]
  onSelectChoice: (choiceId: string) => void
  onSubmitCustomReply: (text: string) => void
  allMatches?: TranscriptMatch[]
  visitedTurnIds?: string[]
  exposedItems?: string[]
  userReplies?: UserReplyRecord[]
  lastOutcomeNote?: string
  endedSafely?: boolean
  isCompactMode?: boolean
  onStartCall: () => void
  onEndCall: () => void
  onConsentKnown: () => void
  onConsentAnalyze: () => void
  onResumeProtection: () => void
  onToggleMute: () => void
  onReplay: () => void
  onOpenLiveTest: () => void
}

function formatElapsed(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds))
  const minutes = Math.floor(safeSeconds / 60)
  const seconds = safeSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

const MONOGRAM_OVERRIDES: Record<string, string> = {
  'SwiftShip Desk': 'SS',
}

function getMonogram(name: string): string {
  const trimmed = name.trim()
  const override = MONOGRAM_OVERRIDES[trimmed]
  if (override) return override

  const words = trimmed.split(/\s+/).filter(Boolean)
  if (words.length === 0) return ''
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return `${words[0][0]}${words[1][0]}`.toUpperCase()
}

const CLOVER_PATH =
  'M36 8 C44 2 58 4 64 14 C70 20 70 28 64 36 C70 44 70 52 64 58 C58 68 44 70 36 64 C28 70 14 68 8 58 C2 52 2 44 8 36 C2 28 2 20 8 14 C14 4 28 2 36 8 Z'

function useIsBelowLg(): boolean {
  const [isBelowLg, setIsBelowLg] = useState(() =>
    typeof window === 'undefined'
      ? false
      : window.matchMedia('(max-width: 1023px)').matches,
  )

  useEffect(() => {
    const query = window.matchMedia('(max-width: 1023px)')
    const handleChange = () => setIsBelowLg(query.matches)
    handleChange()
    query.addEventListener('change', handleChange)
    return () => query.removeEventListener('change', handleChange)
  }, [])

  return isBelowLg
}

function getDisplayIdentity(
  scenario: Scenario,
  currentTurn: ScenarioTurn,
  callStatus: CallStatus,
) {
  const isIdle = callStatus === 'idle'
  const speakerIsLead = currentTurn.speakerName === scenario.callerName
  const displayName =
    isIdle || speakerIsLead ? scenario.callerName : currentTurn.speakerName
  const displayMeta =
    isIdle || speakerIsLead ? scenario.callerNumber : currentTurn.speakerRole
  return { displayName, displayMeta, monogram: getMonogram(displayName) }
}

const COMPACT_GLANCE_STYLES: Record<
  RiskBand,
  {
    card: string
    headline: string
    badge: string
    iconInk: string
    icon: IconName
  }
> = {
  Low: {
    card: 'bg-[var(--bg-surface)] text-[var(--text-primary)]',
    headline: 'text-[var(--green-solid)]',
    badge: 'text-[var(--green-container)]',
    iconInk: 'text-[var(--green-ink)]',
    icon: 'shield',
  },
  Caution: {
    card: 'bg-[var(--caution-container)] text-[var(--caution-ink)]',
    headline: '',
    badge: 'text-[var(--bg-surface)]',
    iconInk: 'text-[var(--caution-ink)]',
    icon: 'alertTriangle',
  },
  High: {
    card: 'bg-[var(--red-container)] text-[var(--red-ink)]',
    headline: '',
    badge: 'text-[var(--bg-surface)]',
    iconInk: 'text-[var(--red-ink)]',
    icon: 'shieldAlert',
  },
}

const COMPACT_TAG_PRIORITY: Record<TacticTag, number> = {
  'Info harvesting': 4,
  Isolation: 3,
  Urgency: 2,
  Authority: 1,
}

const COMPACT_TAG_LABELS: Record<TacticTag, string> = {
  'Info harvesting': 'Asking info',
  Isolation: 'Isolation',
  Urgency: 'Urgency',
  Authority: 'Authority',
}

function getCompactSignalTags(matches: SignalMatch[]): TacticTag[] {
  const uniqueTags = new Set<TacticTag>()
  for (const match of matches) {
    uniqueTags.add(match.tag)
  }
  return Array.from(uniqueTags).sort(
    (first, second) =>
      COMPACT_TAG_PRIORITY[second] - COMPACT_TAG_PRIORITY[first],
  )
}

export interface PostCallVerdict {
  title: string
  summary: string
  container: string
  ink: string
  icon: IconName
}

export function getPostCallVerdict(
  riskScore: number,
  exposedItems: string[],
  endedSafely: boolean | undefined,
  lastOutcomeNote: string | undefined,
): PostCallVerdict {
  const band = getBand(riskScore)
  const summary = lastOutcomeNote?.trim()
    ? lastOutcomeNote
    : band === 'Low'
      ? 'No known scam patterns were matched, though local detection can still miss new tricks. Always verify independently.'
      : band === 'Caution'
        ? 'Some pressure tactics were flagged. Review the transcript before acting.'
        : 'Multiple scam signals were flagged. Review the transcript carefully.'

  if (exposedItems.length > 0) {
    return {
      title: 'Review what was shared',
      summary,
      container: 'text-[var(--red-container)]',
      ink: 'text-[var(--red-ink)]',
      icon: 'shieldAlert',
    }
  }

  if (endedSafely) {
    return {
      title: 'You stayed safe',
      summary,
      container: 'text-[var(--green-container)]',
      ink: 'text-[var(--green-ink)]',
      icon: 'shield',
    }
  }

  if (band === 'Low') {
    return {
      title: 'Call ended',
      summary,
      container: 'text-[var(--blue-container)]',
      ink: 'text-[var(--blue-ink)]',
      icon: 'phoneOff',
    }
  }

  return {
    title: 'Call ended',
    summary,
    container: 'text-[var(--caution-container)]',
    ink: 'text-[var(--caution-ink)]',
    icon: 'alertTriangle',
  }
}

interface DialerButtonProps {
  icon: IconName
  label: string
  ariaLabel?: string
  onClick: () => void
  pressed?: boolean
  active?: boolean
  compact?: boolean
}

function DialerButton({
  icon,
  label,
  ariaLabel,
  onClick,
  pressed,
  active = false,
  compact = false,
}: DialerButtonProps) {
  if (compact) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={ariaLabel ?? label}
        aria-pressed={pressed}
        className={`w-full h-[38px] m3-morph cursor-pointer flex items-center justify-center gap-1 ${
          active
            ? 'rounded-full bg-[var(--blue-container)] text-[var(--blue-ink)]'
            : 'rounded-[13px] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-pill)] active:rounded-[12px]'
        } ${FOCUS_RING}`}
      >
        <AppIcon name={icon} size={14} />
        <span className="text-[10px] font-semibold">{label}</span>
      </button>
    )
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel ?? label}
      aria-pressed={pressed}
      className={`w-full h-[46px] flex flex-col items-center justify-center gap-1 m3-morph cursor-pointer ${
        active
          ? 'rounded-full bg-[var(--blue-container)] text-[var(--blue-ink)]'
          : 'rounded-[15px] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-pill)] active:rounded-[12px]'
      } ${FOCUS_RING}`}
    >
      <AppIcon name={icon} size={16} />
      <span className="text-[10.5px] font-semibold">{label}</span>
    </button>
  )
}

function AudioStatusCue({
  audioStatus,
  onReplay,
}: {
  audioStatus?: AudioStatus
  onReplay: () => void
}) {
  if (audioStatus === 'blocked') {
    return (
      <button
        type="button"
        onClick={onReplay}
        className={`text-[11px] font-semibold text-[var(--blue-solid)] rounded-full m3-morph active:rounded-[12px] px-1 hover:bg-[var(--blue-container)] hover:text-[var(--blue-ink)] cursor-pointer ${FOCUS_RING}`}
      >
        Tap Replay for voice
      </button>
    )
  }

  if (audioStatus === 'unavailable') {
    return (
      <span className="text-[10.5px] text-[var(--text-secondary)]">
        Transcript mode · audio clip not added yet
      </span>
    )
  }

  return null
}

interface TallCallerHeaderProps {
  displayName: string
  displayMeta: string
  monogram: string
  elapsedSeconds: number
}

function TallCallerHeader({
  displayName,
  displayMeta,
  monogram,
  elapsedSeconds,
}: TallCallerHeaderProps) {
  return (
    <div className="flex flex-col items-center text-center shrink-0 pt-1">
      <div className="relative w-[60px] h-[60px] flex items-center justify-center shrink-0">
        <svg
          aria-hidden="true"
          viewBox="0 0 72 72"
          fill="currentColor"
          className="absolute inset-0 w-full h-full text-[var(--blue-container)]"
        >
          <path d={CLOVER_PATH} />
        </svg>
        <span className="relative z-10 text-[18px] font-bold tracking-[-0.02em] text-[var(--blue-ink)]">
          {monogram}
        </span>
      </div>
      <h2 className="mt-2 text-[18px] font-bold tracking-[-0.025em] leading-tight text-[var(--text-primary)]">
        {displayName}
      </h2>
      <p className="mt-0.5 text-[11.5px] text-[var(--text-secondary)] tabular-nums">
        {displayMeta} · {formatElapsed(elapsedSeconds)}
      </p>
    </div>
  )
}

interface CallScreenProps extends Omit<PhoneStageProps, 'isCompactMode'> {
  isCompact: boolean
}

function FullCallScreen({
  scenario,
  currentTurn,
  callStatus,
  consentState,
  elapsedSeconds,
  isMuted,
  isSpeaking,
  audioStatus,
  showCaptions,
  onStartCall,
  onEndCall,
  onConsentKnown,
  onConsentAnalyze,
  onResumeProtection,
  onToggleMute,
  onReplay,
  onOpenLiveTest,
}: CallScreenProps) {
  const isActive = callStatus === 'active'
  const isEnded = callStatus === 'ended'
  const isIdle = callStatus === 'idle'

  const { displayName, displayMeta, monogram } = getDisplayIdentity(
    scenario,
    currentTurn,
    callStatus,
  )

  return (
    <>
      <TallCallerHeader
        displayName={displayName}
        displayMeta={displayMeta}
        monogram={monogram}
        elapsedSeconds={elapsedSeconds}
      />

      <div className="flex-1 min-h-0 flex flex-col justify-center py-2">
        {isIdle ? (
          <div className="w-full rounded-[26px] bg-[var(--bg-surface)] p-4 text-center space-y-3">
            <p className="text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
              {scenario.summary}
            </p>
            <button
              type="button"
              onClick={onStartCall}
              className={`h-11 px-6 rounded-full m3-morph active:rounded-[14px] bg-[var(--blue-solid)] text-[var(--blue-solid-ink)] text-[14px] font-semibold inline-flex items-center justify-center gap-2 hover:brightness-95 cursor-pointer ${FOCUS_RING}`}
            >
              <AppIcon name="phone" size={16} />
              Answer simulated call
            </button>
          </div>
        ) : null}

        {isActive && consentState === 'pending' ? (
          <div className="w-full rounded-[26px] bg-[var(--bg-surface)] p-4 text-center space-y-2.5">
            <p className="text-[14px] font-semibold text-[var(--text-primary)]">
              Do you know this caller?
            </p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={onConsentAnalyze}
                className={`w-full h-11 px-4 rounded-full m3-morph active:rounded-[14px] bg-[var(--blue-solid)] text-[var(--blue-solid-ink)] text-[13.5px] font-semibold inline-flex items-center justify-center hover:brightness-95 cursor-pointer ${FOCUS_RING}`}
              >
                No, analyze call
              </button>
              <button
                type="button"
                onClick={onConsentKnown}
                className={`w-full h-11 px-4 rounded-full m3-morph active:rounded-[14px] bg-[var(--bg-pill)] text-[var(--text-primary)] text-[13.5px] font-semibold inline-flex items-center justify-center hover:brightness-95 cursor-pointer ${FOCUS_RING}`}
              >
                Yes, I know them
              </button>
            </div>
          </div>
        ) : null}

        {isActive && consentState === 'analyzing' && showCaptions ? (
          <div
            aria-live="polite"
            className="w-full max-h-full overflow-y-auto rounded-[22px] bg-[var(--bg-surface)] px-3.5 py-3 text-left space-y-1"
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <p className="flex items-center gap-1.5 text-[10.5px] font-semibold text-[var(--blue-solid)]">
                <span
                  aria-hidden="true"
                  className={`w-1.5 h-1.5 rounded-full bg-[var(--blue-solid)] ${
                    isSpeaking ? 'motion-safe:animate-pulse' : ''
                  }`}
                />
                Live caption
              </p>
              {audioStatus === 'playing' ? (
                <span className="text-[10.5px] font-medium text-[var(--text-secondary)]">
                  Caller speaking
                </span>
              ) : null}
              <AudioStatusCue audioStatus={audioStatus} onReplay={onReplay} />
            </div>
            <p className="text-[13px] leading-[1.45] text-[var(--text-primary)]">
              {currentTurn.transcript}
            </p>
          </div>
        ) : null}

        {isActive && consentState === 'known' ? (
          <div className="w-full rounded-[26px] bg-[var(--bg-surface)] p-4 text-center space-y-2">
            <p className="text-[14px] font-semibold text-[var(--text-primary)]">
              Protection paused
            </p>
            <button
              type="button"
              onClick={onResumeProtection}
              className={`min-h-[42px] px-4 rounded-full m3-morph active:rounded-[14px] bg-[var(--blue-container)] text-[var(--blue-ink)] text-[13.5px] font-semibold inline-flex items-center justify-center hover:brightness-95 cursor-pointer ${FOCUS_RING}`}
            >
              Turn protection back on
            </button>
          </div>
        ) : null}

        {isEnded ? (
          <div className="w-full rounded-[26px] bg-[var(--bg-surface)] p-4 text-center space-y-3">
            <p className="tabular-nums text-[13.5px] font-medium text-[var(--text-primary)]">
              Call ended · {formatElapsed(elapsedSeconds)}
            </p>
            <button
              type="button"
              onClick={onStartCall}
              className={`min-h-[42px] px-5 rounded-full m3-morph active:rounded-[14px] bg-[var(--blue-solid)] text-[var(--blue-solid-ink)] text-[13.5px] font-semibold inline-flex items-center justify-center hover:brightness-95 cursor-pointer ${FOCUS_RING}`}
            >
              Start again
            </button>
          </div>
        ) : null}
      </div>

      {isActive ? (
        <div className="shrink-0">
          <div className="rounded-[24px] bg-[var(--bg-surface)] p-2 space-y-2">
            <div className="grid grid-cols-3 gap-2">
              <DialerButton
                icon={isMuted ? 'volume' : 'volumeOff'}
                label="Mute"
                onClick={onToggleMute}
                pressed={isMuted}
                active={isMuted}
              />
              <DialerButton
                icon="replay"
                label="Replay"
                onClick={onReplay}
              />
              <DialerButton
                icon="mic"
                label="Live test"
                onClick={onOpenLiveTest}
              />
            </div>
            <button
              type="button"
              onClick={onEndCall}
              aria-label="End call"
              className={`h-10 w-full rounded-full m3-morph active:rounded-[14px] bg-[var(--red-solid)] text-[var(--red-solid-ink)] flex items-center justify-center gap-1.5 text-[13px] font-semibold hover:brightness-95 cursor-pointer ${FOCUS_RING}`}
            >
              <AppIcon name="phoneOff" size={16} />
              <span>End call</span>
            </button>
          </div>
        </div>
      ) : null}
    </>
  )
}

function CompactCallScreen({
  scenario,
  currentTurn,
  callStatus,
  consentState,
  elapsedSeconds,
  isMuted,
  audioStatus,
  showCaptions,
  riskScore,
  matches,
  choices,
  allMatches,
  visitedTurnIds,
  exposedItems = [],
  userReplies = [],
  lastOutcomeNote,
  endedSafely,
  onStartCall,
  onEndCall,
  onConsentKnown,
  onConsentAnalyze,
  onResumeProtection,
  onToggleMute,
  onReplay,
  onOpenLiveTest,
  onSelectChoice,
  onSubmitCustomReply,
}: CallScreenProps) {
  const [openDrawer, setOpenDrawer] = useState<
    'signals' | 'caption' | 'tip' | null
  >(null)
  const [confirmKnownOpen, setConfirmKnownOpen] = useState(false)
  const [customOpen, setCustomOpen] = useState(false)
  const [customDraft, setCustomDraft] = useState('')
  const customReplyRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    setOpenDrawer(null)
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

  const isActive = callStatus === 'active'
  const isEnded = callStatus === 'ended'
  const isIdle = callStatus === 'idle'

  const band = getBand(riskScore)
  const glanceStyle = COMPACT_GLANCE_STYLES[band]
  const glance =
    band === 'High'
      ? { title: 'Hang up now', subline: 'Strong scam signs' }
      : band === 'Caution'
        ? { title: 'Pause first', subline: "Don't share details" }
        : matches.length > 0
          ? { title: 'Stay alert', subline: 'Watch what they ask' }
          : {
              title: 'No pattern matched',
              subline: 'Still verify independently',
            }
  const { displayName, monogram } = getDisplayIdentity(
    scenario,
    currentTurn,
    callStatus,
  )

  const uniqueSignalTags = getCompactSignalTags(matches)
  const visibleSignalTags = uniqueSignalTags.slice(0, 2)
  const extraSignalTagCount = Math.max(0, uniqueSignalTags.length - 2)
  const signalOverflowLabel =
    extraSignalTagCount > 0 ? `+${extraSignalTagCount}` : 'All'

  const toggleDrawer = (drawer: 'signals' | 'caption' | 'tip') => {
    setConfirmKnownOpen(false)
    setOpenDrawer((current) => (current === drawer ? null : drawer))
  }

  const handleKnownClick = () => {
    if (riskScore >= 65) {
      setOpenDrawer(null)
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
    <>
      {isEnded ? null : (
        <div className="flex items-center gap-2 min-w-0 shrink-0">
          <div className="relative w-8 h-8 flex items-center justify-center shrink-0">
            <svg
              aria-hidden="true"
              viewBox="0 0 72 72"
              fill="currentColor"
              className="absolute inset-0 w-full h-full text-[var(--blue-container)]"
            >
              <path d={CLOVER_PATH} />
            </svg>
            <span className="relative z-10 text-[10px] font-bold tracking-[-0.02em] text-[var(--blue-ink)]">
              {monogram}
            </span>
          </div>
          <div className="min-w-0">
            <p className="text-[13px] font-bold leading-tight truncate text-[var(--text-primary)]">
              {displayName}
            </p>
            <p className="text-[11px] text-[var(--text-secondary)] tabular-nums">
              {formatElapsed(elapsedSeconds)}
            </p>
          </div>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-2 px-1.5 pt-1 pb-4">
        {isIdle ? (
          <div className="my-auto w-full rounded-[22px] bg-[var(--bg-surface)] p-4 text-center space-y-3">
            <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
              {scenario.summary}
            </p>
            <button
              type="button"
              onClick={onStartCall}
              className={`h-10 px-5 rounded-full m3-morph active:rounded-[14px] bg-[var(--blue-solid)] text-[var(--blue-solid-ink)] text-[13px] font-semibold inline-flex items-center justify-center gap-2 hover:brightness-95 cursor-pointer ${FOCUS_RING}`}
            >
              <AppIcon name="phone" size={15} />
              Answer simulated call
            </button>
          </div>
        ) : null}

        {isActive && consentState === 'pending' ? (
          <div className="my-auto w-full rounded-[22px] bg-[var(--bg-surface)] p-3.5 text-center space-y-2.5">
            <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
              Do you know this caller?
            </p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={onConsentAnalyze}
                className={`w-full h-10 px-4 rounded-full m3-morph active:rounded-[14px] bg-[var(--blue-solid)] text-[var(--blue-solid-ink)] text-[13px] font-semibold inline-flex items-center justify-center hover:brightness-95 cursor-pointer ${FOCUS_RING}`}
              >
                No, analyze call
              </button>
              <button
                type="button"
                onClick={onConsentKnown}
                className={`w-full h-10 px-4 rounded-full m3-morph active:rounded-[14px] bg-[var(--bg-pill)] text-[var(--text-primary)] text-[13px] font-semibold inline-flex items-center justify-center hover:brightness-95 cursor-pointer ${FOCUS_RING}`}
              >
                Yes, I know them
              </button>
            </div>
          </div>
        ) : null}

        {isActive && consentState === 'analyzing' ? (
          <>
            <div
              aria-live="polite"
              className={`w-full rounded-[22px] p-3 transition-colors shrink-0 ${glanceStyle.card}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p
                    className={`${
                      band === 'Low' && matches.length === 0
                        ? 'text-[14.5px]'
                        : 'text-[17px]'
                    } font-bold tracking-[-0.025em] leading-tight ${glanceStyle.headline}`}
                  >
                    {glance.title}
                  </p>
                  <p className="text-[11px] opacity-80 mt-0.5">
                    {glance.subline}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[22px] font-bold tracking-[-0.04em] leading-none tabular-nums">
                    {riskScore}
                  </span>
                  <M3ScallopBadge className={`w-8! h-8! ${glanceStyle.badge}`}>
                    <AppIcon
                      name={glanceStyle.icon}
                      size={15}
                      className={glanceStyle.iconInk}
                    />
                  </M3ScallopBadge>
                </div>
              </div>

              <div className="mt-2 h-6 flex items-center gap-1 flex-nowrap overflow-hidden">
                {visibleSignalTags.map((tag) => (
                  <span
                    key={tag}
                    title={tag}
                    className={`h-6 shrink-0 whitespace-nowrap inline-flex items-center px-2 rounded-full text-[10.5px] font-semibold leading-none ${
                      band === 'Low'
                        ? 'bg-[var(--red-container)] text-[var(--red-ink)]'
                        : 'bg-[var(--bg-surface)] text-[var(--text-primary)]'
                    }`}
                  >
                    {COMPACT_TAG_LABELS[tag]}
                  </span>
                ))}
                {matches.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => toggleDrawer('signals')}
                    aria-expanded={openDrawer === 'signals'}
                    className={`h-6 shrink-0 whitespace-nowrap inline-flex items-center px-2 rounded-full text-[10.5px] font-semibold leading-none cursor-pointer bg-[var(--bg-pill)] text-[var(--text-secondary)] hover:bg-[var(--blue-container)] hover:text-[var(--blue-ink)] ${FOCUS_RING}`}
                  >
                    {signalOverflowLabel}
                  </button>
                ) : null}
              </div>
            </div>

            <div className="flex items-center justify-between gap-1.5 shrink-0">
              <div className="flex items-center gap-1.5">
                {showCaptions ? (
                  <button
                    type="button"
                    onClick={() => toggleDrawer('caption')}
                    aria-expanded={openDrawer === 'caption'}
                    className={`h-7 px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 m3-morph cursor-pointer ${
                      openDrawer === 'caption'
                        ? 'bg-[var(--blue-container)] text-[var(--blue-ink)]'
                        : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                    } ${FOCUS_RING}`}
                  >
                    <AppIcon name="captions" size={12} />
                    Caption
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => toggleDrawer('tip')}
                  aria-expanded={openDrawer === 'tip'}
                  className={`h-7 px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 m3-morph cursor-pointer ${
                    openDrawer === 'tip'
                      ? 'bg-[var(--blue-container)] text-[var(--blue-ink)]'
                      : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                  } ${FOCUS_RING}`}
                >
                  Tip
                </button>
              </div>
              <button
                type="button"
                onClick={handleKnownClick}
                className={`h-7 px-2.5 rounded-full text-[11px] font-semibold bg-[var(--bg-surface)] text-[var(--text-secondary)] m3-morph cursor-pointer ${FOCUS_RING}`}
              >
                Known
              </button>
            </div>

            {audioStatus === 'blocked' || audioStatus === 'unavailable' ? (
              <div className="flex items-center shrink-0">
                <AudioStatusCue audioStatus={audioStatus} onReplay={onReplay} />
              </div>
            ) : null}

            {confirmKnownOpen ? (
              <div
                role="group"
                aria-label="Confirm known person"
                aria-live="polite"
                className="rounded-[16px] bg-[var(--caution-container)] text-[var(--caution-ink)] p-2.5 text-[11.5px] leading-[1.4] space-y-2"
              >
                <p>This call shows multiple scam signals. Are you sure?</p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleConfirmKnown}
                    className={`min-h-[30px] px-3 rounded-full m3-morph active:rounded-[12px] bg-[var(--blue-solid)] text-[var(--blue-solid-ink)] text-[11px] font-semibold hover:brightness-95 cursor-pointer ${FOCUS_RING}`}
                  >
                    Yes, mark safe
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmKnownOpen(false)}
                    className={`min-h-[30px] px-3 rounded-full m3-morph active:rounded-[12px] bg-[var(--bg-surface)] text-[var(--text-primary)] text-[11px] font-semibold hover:brightness-95 cursor-pointer ${FOCUS_RING}`}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : openDrawer === 'signals' ? (
              <div className="rounded-[16px] bg-[var(--bg-surface)] px-3 py-2 flex flex-wrap gap-1 max-h-[84px] overflow-y-auto shrink-0">
                {matches.map((match, index) => (
                  <span
                    key={`${match.start}-${match.end}-${match.tag}-${index}`}
                    title={match.tag}
                    className="px-2 py-0.5 rounded-full bg-[var(--red-container)] text-[var(--red-ink)] text-[10.5px] font-semibold"
                  >
                    {match.phrase}
                  </span>
                ))}
              </div>
            ) : openDrawer === 'caption' && showCaptions ? (
              <div
                aria-live="polite"
                className="rounded-[16px] bg-[var(--bg-surface)] px-3 py-2 text-[12px] leading-[1.4] text-[var(--text-primary)] max-h-[84px] overflow-y-auto shrink-0"
              >
                {currentTurn.transcript}
              </div>
            ) : openDrawer === 'tip' ? (
              <div className="rounded-[16px] bg-[var(--bg-surface)] px-3 py-2 text-[12px] leading-[1.4] text-[var(--text-secondary)] font-coaching max-h-[84px] overflow-y-auto shrink-0">
                {currentTurn.coachingTip}
              </div>
            ) : null}

            <p className="text-[10.5px] font-semibold text-[var(--text-secondary)] pt-0.5">
              Practice reply
            </p>

            <div className="flex flex-col gap-[3px]">
              {choices.map((choice, index) => (
                <button
                  key={choice.id}
                  type="button"
                  onClick={() => onSelectChoice(choice.id)}
                  className={`w-full min-h-[40px] px-3 py-2 ${getStackRadius(index, choices.length)} m3-morph active:rounded-[14px] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--blue-container)] hover:text-[var(--blue-ink)] text-left flex items-center justify-between gap-2 cursor-pointer ${FOCUS_RING}`}
                >
                  <span className="font-coaching text-[12px] font-semibold leading-[1.3]">
                    {choice.text}
                  </span>
                  <svg
                    width="12"
                    height="12"
                    viewBox="0 0 14 14"
                    fill="none"
                    aria-hidden="true"
                    className="shrink-0"
                  >
                    <path
                      d="M2.5 7H11.5M8 3.5L11.5 7L8 10.5"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
              ))}
            </div>

            <div className="pt-0.5">
              <button
                type="button"
                onClick={() => setCustomOpen((open) => !open)}
                aria-expanded={customOpen}
                aria-label="Or type your own reply"
                className={`h-8 px-3 rounded-full bg-[var(--bg-pill)] text-[var(--text-secondary)] hover:bg-[var(--blue-container)] hover:text-[var(--blue-ink)] text-[11px] font-semibold m3-morph active:rounded-[12px] ${FOCUS_RING}`}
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
                    className={`box-border w-full rounded-[14px] bg-[var(--bg-surface)] px-3 py-2 text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 resize-none overflow-y-auto ${FOCUS_RING}`}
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
                    className={`h-9 px-4 rounded-full bg-[var(--blue-solid)] text-[var(--blue-solid-ink)] text-[12px] font-semibold m3-morph active:rounded-[14px] disabled:opacity-50 disabled:cursor-not-allowed ${FOCUS_RING}`}
                  >
                    Send reply
                  </button>
                </div>
              ) : null}
            </div>
          </>
        ) : null}

        {isActive && consentState === 'known' ? (
          <div className="my-auto w-full rounded-[22px] bg-[var(--bg-surface)] p-4 text-center space-y-2.5">
            <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
              Protection paused
            </p>
            <button
              type="button"
              onClick={onResumeProtection}
              className={`h-10 px-4 rounded-full m3-morph active:rounded-[14px] bg-[var(--blue-container)] text-[var(--blue-ink)] text-[12.5px] font-semibold inline-flex items-center justify-center hover:brightness-95 cursor-pointer ${FOCUS_RING}`}
            >
              Turn back on
            </button>
          </div>
        ) : null}

        {isEnded ? (
          <div className="flex-1 min-h-0 flex flex-col gap-3 pt-1">
            <div className="shrink-0 flex items-start gap-2.5">
              <M3ScallopBadge className={verdict.container}>
                <AppIcon
                  name={verdict.icon}
                  size={16}
                  className={verdict.ink}
                />
              </M3ScallopBadge>
              <div className="min-w-0 pt-0.5">
                <p className="text-[14px] font-bold tracking-[-0.02em] leading-tight text-[var(--text-primary)]">
                  {verdict.title}
                </p>
                <p className="mt-0.5 font-coaching text-[11px] leading-[1.45] text-[var(--text-secondary)]">
                  {verdict.summary}
                </p>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5">
              {exposedItems.length > 0 ? (
                <div className="rounded-[16px] bg-[var(--red-container)] text-[var(--red-ink)] px-3 py-2 text-[11.5px]">
                  <p className="font-semibold">Info you shared</p>
                  <ul className="mt-0.5 list-disc pl-4 space-y-0.5 font-coaching leading-[1.4]">
                    {exposedItems.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {slippedReplies.length > 0 ? (
                <div className="rounded-[16px] bg-[var(--red-container)] text-[var(--red-ink)] px-3 py-2 text-[11.5px]">
                  <p className="font-semibold">Where you slipped</p>
                  <div className="mt-1 space-y-1.5">
                    {slippedReplies.map((reply) => (
                      <div key={reply.id} className="space-y-0.5">
                        <p className="font-coaching text-[11.5px] leading-[1.5]">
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
                        <p className="font-coaching text-[11px] leading-[1.4] opacity-90">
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
                <div className="rounded-[16px] bg-[var(--green-container)] text-[var(--green-ink)] px-3 py-2 text-[11.5px]">
                  <p className="font-semibold">Good pushback</p>
                  <div className="mt-1 space-y-1">
                    {safeReplies.map((reply) => (
                      <div key={reply.id} className="space-y-0.5">
                        <p className="font-coaching text-[11.5px] leading-[1.5]">
                          “{reply.text}”
                        </p>
                        <p className="font-coaching text-[11px] leading-[1.4] opacity-90">
                          {reply.analysis.coachingNote}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="rounded-[18px] bg-[var(--bg-surface)] px-3.5 py-3 space-y-2">
                <p className="text-[10.5px] font-semibold text-[var(--text-secondary)]">
                  Transcript
                </p>
                <div className="space-y-2">
                  {visitedTurns.map((turn) => (
                    <div key={turn.id} className="space-y-1">
                      <div className="space-y-0.5">
                        <p className="text-[10.5px] font-semibold text-[var(--text-secondary)]">
                          {turn.speakerName}
                        </p>
                        <p className="font-coaching text-[11.5px] leading-[1.5] text-[var(--text-primary)]">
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
                          <div key={reply.id} className="space-y-0.5">
                            <p className="text-[10.5px] font-semibold text-[var(--text-secondary)]">
                              You
                            </p>
                            <p className="font-coaching text-[11.5px] leading-[1.5] text-[var(--text-primary)]">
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
            </div>

            <div className="shrink-0 pt-1 space-y-2.5">
              <div className="space-y-1.5">
                <p className="text-[10.5px] font-semibold text-[var(--text-secondary)]">
                  Report it
                </p>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={REPORTING_LINKS.us.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`h-9 sm:h-8 px-3 rounded-full m3-morph active:rounded-[12px] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--blue-container)] hover:text-[var(--blue-ink)] text-[11px] font-semibold inline-flex items-center ${FOCUS_RING}`}
                  >
                    US: reportfraud.ftc.gov
                  </a>
                  <a
                    href={REPORTING_LINKS.india.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`h-9 sm:h-8 px-3 rounded-full m3-morph active:rounded-[12px] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--blue-container)] hover:text-[var(--blue-ink)] text-[11px] font-semibold inline-flex items-center ${FOCUS_RING}`}
                  >
                    India: 1930 · cybercrime.gov.in
                  </a>
                </div>
              </div>

              <button
                type="button"
                onClick={onStartCall}
                className={`h-11 sm:h-10 w-full rounded-full m3-morph active:rounded-[14px] bg-[var(--blue-solid)] text-[var(--blue-solid-ink)] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 hover:brightness-95 cursor-pointer ${FOCUS_RING}`}
              >
                <AppIcon name="replay" size={15} />
                Start again
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {isActive ? (
        <div className="shrink-0">
          <div className="rounded-[22px] bg-[var(--bg-surface)] p-2 space-y-1.5">
            <div className="grid grid-cols-3 gap-1.5">
              <DialerButton
                compact
                icon={isMuted ? 'volume' : 'volumeOff'}
                label="Mute"
                onClick={onToggleMute}
                pressed={isMuted}
                active={isMuted}
              />
              <DialerButton
                compact
                icon="replay"
                label="Replay"
                onClick={onReplay}
              />
              <DialerButton
                compact
                icon="mic"
                label="Live"
                ariaLabel="Live test"
                onClick={onOpenLiveTest}
              />
            </div>
            <button
              type="button"
              onClick={onEndCall}
              aria-label="End call"
              className={`h-[38px] w-full rounded-full m3-morph active:rounded-[12px] bg-[var(--red-solid)] text-[var(--red-solid-ink)] text-[12.5px] font-semibold flex items-center justify-center gap-1.5 hover:brightness-95 cursor-pointer ${FOCUS_RING}`}
            >
              <AppIcon name="phoneOff" size={14} />
              <span>End call</span>
            </button>
          </div>
        </div>
      ) : null}
    </>
  )
}

function CallScreen(props: CallScreenProps) {
  if (props.isCompact) return <CompactCallScreen {...props} />
  return <FullCallScreen {...props} />
}

export function PhoneStage(props: PhoneStageProps) {
  const { isCompactMode = false, ...screenProps } = props
  const isBelowLg = useIsBelowLg()
  const isCompact = isCompactMode || isBelowLg

  return (
    <section
      aria-label="Simulated call"
      className="w-full max-w-[300px] lg:w-[290px] shrink-0 h-[570px] lg:h-full bg-[#1A1C1E] p-[6px] rounded-[38px] shadow-[0_18px_42px_rgba(15,23,42,0.12)] max-sm:bg-transparent max-sm:p-0 max-sm:rounded-[28px] max-sm:shadow-none max-sm:h-[calc(100dvh-76px)] max-sm:min-h-[540px] max-sm:max-w-none"
    >
      <div className="w-full h-full rounded-[32px] max-sm:rounded-[28px] bg-[var(--bg-canvas)] text-[var(--text-primary)] overflow-hidden flex flex-col relative">
        <div className="h-7 px-5 flex items-center justify-between text-[10.5px] font-medium text-[var(--text-secondary)] tabular-nums shrink-0 relative max-sm:hidden">
          <span>9:41</span>
          <span
            aria-hidden="true"
            className="w-2 h-2 rounded-full bg-[#1A1C1E] absolute left-1/2 top-2.5 -translate-x-1/2"
          />
          <div className="flex items-center gap-1.5" aria-hidden="true">
            <svg
              width="14"
              height="10"
              viewBox="0 0 14 10"
              fill="none"
              className="shrink-0"
            >
              <rect x="0" y="6.5" width="2" height="3.5" rx="0.5" fill="currentColor" />
              <rect x="3.5" y="4.5" width="2" height="5.5" rx="0.5" fill="currentColor" />
              <rect x="7" y="2.5" width="2" height="7.5" rx="0.5" fill="currentColor" />
              <rect x="10.5" y="0.5" width="2" height="9.5" rx="0.5" fill="currentColor" />
            </svg>
            <svg
              width="20"
              height="10"
              viewBox="0 0 20 10"
              fill="none"
              className="shrink-0"
            >
              <rect
                x="0.5"
                y="0.5"
                width="16"
                height="9"
                rx="2.5"
                stroke="currentColor"
                strokeOpacity="0.45"
              />
              <rect x="2" y="2" width="12" height="6" rx="1.2" fill="currentColor" />
              <path
                d="M18 3.25C18.85 3.6 19.5 4.25 19.5 5C19.5 5.75 18.85 6.4 18 6.75V3.25Z"
                fill="currentColor"
                fillOpacity="0.55"
              />
            </svg>
          </div>
        </div>

        <div className="flex-1 min-h-0 px-3.5 pt-2 pb-3 flex flex-col justify-between gap-2">
          <CallScreen {...screenProps} isCompact={isCompact} />
        </div>
      </div>
    </section>
  )
}
