import { useEffect, useMemo, useRef, useState } from 'react'
import {
  SELF_CHECK_ITEMS,
  loadSelfCheckStats,
  saveSelfCheckStats,
} from '../data/selfCheck'
import type { SelfCheckStats } from '../data/selfCheck'
import { scoreTurn } from '../engine/riskEngine'
import type { RiskBand } from '../engine/riskEngine'
import { AppIcon } from './AppIcon'
import type { IconName } from './AppIcon'
import {
  FOCUS_RING,
  LOW_BAND_HINT,
  M3ScallopBadge,
  formatBandLabel,
  getStackRadius,
} from './ui'

export interface SelfCheckDrawerProps {
  open: boolean
  onClose: () => void
}

interface AnswerRecord {
  itemId: string
  choiceId: string
  wasSafe: boolean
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

export function SelfCheckDrawer({ open, onClose }: SelfCheckDrawerProps) {
  const [stepIndex, setStepIndex] = useState(0)
  const [selectedChoiceId, setSelectedChoiceId] = useState<string | null>(null)
  const [answers, setAnswers] = useState<AnswerRecord[]>([])
  const [completed, setCompleted] = useState(false)
  const [stats, setStats] = useState<SelfCheckStats | null>(null)
  const [previousBest, setPreviousBest] = useState<number | null>(null)
  const feedbackRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return
    setStats(loadSelfCheckStats())
  }, [open])

  useEffect(() => {
    if (!open || selectedChoiceId === null) return
    const node = feedbackRef.current
    if (!node) return
    const reduceMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches
    node.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
      block: 'end',
    })
  }, [open, selectedChoiceId])

  useEffect(() => {
    if (!open) return

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  const total = SELF_CHECK_ITEMS.length
  const currentItem = SELF_CHECK_ITEMS[Math.min(stepIndex, total - 1)]

  const liveEngineResult = useMemo(
    () => scoreTurn(currentItem.transcript),
    [currentItem.transcript],
  )

  const handleSelectChoice = (choiceId: string) => {
    if (selectedChoiceId !== null) return
    setSelectedChoiceId(choiceId)
  }

  const handleAdvance = () => {
    if (selectedChoiceId === null) return

    const wasSafe = currentItem.safeChoiceIds.includes(selectedChoiceId)
    const nextAnswers: AnswerRecord[] = [
      ...answers,
      { itemId: currentItem.id, choiceId: selectedChoiceId, wasSafe },
    ]
    setAnswers(nextAnswers)

    if (stepIndex + 1 >= total) {
      const safeCount = nextAnswers.filter((record) => record.wasSafe).length
      const existing = loadSelfCheckStats()
      setPreviousBest(existing ? existing.bestScore : null)
      const saved = saveSelfCheckStats(safeCount)
      setStats(saved)
      setCompleted(true)
      setSelectedChoiceId(null)
      return
    }

    setStepIndex((index) => index + 1)
    setSelectedChoiceId(null)
  }

  const handleRetry = () => {
    setStepIndex(0)
    setSelectedChoiceId(null)
    setAnswers([])
    setCompleted(false)
    setPreviousBest(null)
    setStats(loadSelfCheckStats())
  }

  if (!open) return null

  const answeredSafe =
    selectedChoiceId !== null &&
    currentItem.safeChoiceIds.includes(selectedChoiceId)
  const engineTags = Array.from(
    new Set(liveEngineResult.matches.map((match) => match.tag)),
  )
  const engineBandStyle = BAND_STYLES[liveEngineResult.band]
  const mlCues = liveEngineResult.ml?.applied
    ? liveEngineResult.ml.cues.slice(0, 3)
    : []

  const safeCount = answers.filter((record) => record.wasSafe).length
  const isNewBest =
    completed && (previousBest === null || safeCount > previousBest)

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="self-check-title"
        onClick={(event) => event.stopPropagation()}
        className="w-full sm:max-w-[540px] max-h-[90dvh] sm:max-h-[88dvh] bg-[var(--bg-surface)] text-[var(--text-primary)] rounded-t-[28px] sm:rounded-[32px] p-5 sm:p-6 shadow-[0_18px_42px_rgba(15,23,42,0.16)] flex flex-col gap-4 overflow-hidden"
      >
        <div className="flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="self-check-title"
                className="text-[22px] font-bold tracking-[-0.025em] text-[var(--text-primary)]"
              >
                2-min self-check
              </h2>
              {stats && stats.attempts > 0 ? (
                <span className="inline-flex items-center rounded-full bg-[var(--bg-pill)] px-2.5 py-0.5 text-[11.5px] font-semibold text-[var(--text-secondary)] tabular-nums">
                  Best {stats.bestScore} / {total}
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 text-[12.5px] text-[var(--text-secondary)] tabular-nums">
              {completed
                ? `Completed · ${total} practice calls`
                : `Call ${stepIndex + 1} of ${total} · Spot subtle scams and safe advisories`}
            </p>
          </div>

          <button
            type="button"
            aria-label="Close self-check"
            onClick={onClose}
            className={`w-9 h-9 shrink-0 rounded-full bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-pill)] flex items-center justify-center m3-morph active:rounded-[12px] cursor-pointer ${FOCUS_RING}`}
          >
            <AppIcon name="close" size={18} />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden space-y-4 px-1 py-0.5 -mx-1">
          {completed ? (
            <div className="space-y-4">
              <div className="rounded-[22px] bg-[var(--bg-canvas)] p-5 flex items-start gap-3.5">
                <M3ScallopBadge
                  className={
                    safeCount === total
                      ? 'text-[var(--green-container)]'
                      : safeCount >= total - 1
                        ? 'text-[var(--blue-container)]'
                        : 'text-[var(--caution-container)]'
                  }
                >
                  <AppIcon
                    name={
                      safeCount === total
                        ? 'shield'
                        : safeCount >= total - 1
                          ? 'check'
                          : 'alertTriangle'
                    }
                    size={18}
                    className={
                      safeCount === total
                        ? 'text-[var(--green-ink)]'
                        : safeCount >= total - 1
                          ? 'text-[var(--blue-ink)]'
                          : 'text-[var(--caution-ink)]'
                    }
                  />
                </M3ScallopBadge>
                <div className="min-w-0">
                  <p className="text-[22px] font-bold tracking-[-0.03em] leading-tight text-[var(--text-primary)] tabular-nums">
                    {safeCount} / {total} safe calls
                  </p>
                  <p className="mt-1 font-coaching text-[13.5px] leading-relaxed text-[var(--text-secondary)] tabular-nums">
                    {isNewBest && previousBest !== null
                      ? `New personal best — beat your previous ${previousBest} / ${total}.`
                      : stats
                        ? `Personal best: ${stats.bestScore} / ${total} · Attempts: ${stats.attempts}`
                        : 'Saved locally in this browser.'}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                  Call recap
                </p>
                <div className="flex flex-col gap-2">
                  {SELF_CHECK_ITEMS.map((item) => {
                    const record = answers.find(
                      (entry) => entry.itemId === item.id,
                    )
                    const wasSafe = record?.wasSafe ?? false
                    return (
                      <div
                        key={item.id}
                        className="rounded-[18px] bg-[var(--bg-canvas)] px-4 py-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                            {item.callerLabel}
                          </p>
                          <p className="text-[11.5px] text-[var(--text-secondary)]">
                            {item.isScam ? 'Scam attempt' : 'Legitimate call'} ·{' '}
                            {item.languageTag}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 inline-flex items-center rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${
                            wasSafe
                              ? 'bg-[var(--green-container)] text-[var(--green-ink)]'
                              : 'bg-[var(--red-container)] text-[var(--red-ink)]'
                          }`}
                        >
                          {wasSafe ? 'Safe choice' : 'Risky choice'}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleRetry}
                  className={`h-10 px-5 rounded-full m3-morph active:rounded-[14px] bg-[var(--blue-solid)] text-[var(--blue-solid-ink)] text-[13px] font-semibold inline-flex items-center justify-center gap-2 hover:brightness-95 cursor-pointer ${FOCUS_RING}`}
                >
                  <AppIcon name="replay" size={15} />
                  Try again
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className={`h-10 px-5 rounded-full m3-morph active:rounded-[14px] bg-[var(--bg-pill)] text-[var(--text-primary)] hover:bg-[var(--blue-container)] hover:text-[var(--blue-ink)] text-[13px] font-semibold inline-flex items-center justify-center cursor-pointer ${FOCUS_RING}`}
                >
                  Close
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="rounded-[22px] bg-[var(--bg-canvas)] p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                    {currentItem.callerLabel}
                  </span>
                  <span className="inline-flex items-center rounded-full bg-[var(--bg-pill)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                    {currentItem.languageTag}
                  </span>
                </div>
                <p className="font-coaching text-[14px] leading-[1.6] text-[var(--text-primary)]">
                  “{currentItem.transcript}”
                </p>
              </div>

              <div className="space-y-2">
                <p className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                  What would you do?
                </p>
                <div className="flex flex-col gap-[4px]">
                  {currentItem.choices.map((choice, index) => {
                    const isSelected = selectedChoiceId === choice.id
                    const isSafeOption = currentItem.safeChoiceIds.includes(
                      choice.id,
                    )

                    let rowStyle =
                      'bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--blue-container)] hover:text-[var(--blue-ink)] cursor-pointer'
                    if (selectedChoiceId !== null) {
                      if (isSelected) {
                        rowStyle = isSafeOption
                          ? 'bg-[var(--green-container)] text-[var(--green-ink)]'
                          : 'bg-[var(--red-container)] text-[var(--red-ink)]'
                      } else {
                        rowStyle =
                          'bg-[var(--bg-pill)] text-[var(--text-secondary)] opacity-80'
                      }
                    }

                    return (
                      <button
                        key={choice.id}
                        type="button"
                        disabled={selectedChoiceId !== null}
                        aria-pressed={isSelected}
                        onClick={() => handleSelectChoice(choice.id)}
                        className={`w-full min-h-[46px] px-4 py-2.5 ${getStackRadius(index, currentItem.choices.length)} m3-morph ${
                          selectedChoiceId === null
                            ? 'hover:rounded-[18px] active:rounded-[14px]'
                            : ''
                        } text-left flex items-center justify-between gap-3 ${rowStyle} ${FOCUS_RING}`}
                      >
                        <span className="font-coaching text-[13.5px] font-semibold leading-[1.35]">
                          {choice.text}
                        </span>
                        {isSelected ? (
                          <AppIcon
                            name={isSafeOption ? 'check' : 'alertTriangle'}
                            size={16}
                            className="shrink-0"
                          />
                        ) : null}
                      </button>
                    )
                  })}
                </div>
              </div>

              {selectedChoiceId !== null ? (
                <div ref={feedbackRef} className="space-y-3" aria-live="polite">
                  <div
                    className={`rounded-[18px] p-4 space-y-1.5 ${
                      answeredSafe
                        ? 'bg-[var(--green-container)] text-[var(--green-ink)]'
                        : 'bg-[var(--red-container)] text-[var(--red-ink)]'
                    }`}
                  >
                    <p className="text-[13px] font-semibold">
                      {answeredSafe
                        ? 'That kept you safe'
                        : 'That choice puts you at risk'}{' '}
                      ·{' '}
                      {currentItem.isScam ? 'Scam attempt' : 'Legitimate call'}
                    </p>
                    <p className="font-coaching text-[13px] leading-[1.5]">
                      {currentItem.explanation}
                    </p>
                    <p className="font-coaching text-[12px] leading-[1.45] opacity-85">
                      {currentItem.tacticNote}
                    </p>
                  </div>

                  <div className="rounded-[18px] bg-[var(--bg-pill)] p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                          HoldOn local hybrid engine right now
                        </p>
                        <p
                          className={`mt-0.5 text-[13px] font-semibold ${engineBandStyle.caption}`}
                        >
                          {formatBandLabel(liveEngineResult.band)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[22px] font-bold tracking-[-0.03em] leading-none tabular-nums text-[var(--text-primary)]">
                          {liveEngineResult.score}
                        </span>
                        <M3ScallopBadge
                          className={`w-8! h-8! ${engineBandStyle.container}`}
                        >
                          <AppIcon
                            name={engineBandStyle.icon}
                            size={15}
                            className={engineBandStyle.ink}
                          />
                        </M3ScallopBadge>
                      </div>
                    </div>

                    {engineTags.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                          Flagged
                        </span>
                        {engineTags.map((tag) => (
                          <span
                            key={tag}
                            className="inline-flex items-center rounded-full bg-[var(--red-container)] text-[var(--red-ink)] px-2.5 py-0.5 text-[11px] font-semibold"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    ) : mlCues.length === 0 ? (
                      <p className="text-[11.5px] text-[var(--text-secondary)]">
                        {liveEngineResult.safeIgnored
                          ? 'Safe advisory notice ignored · '
                          : ''}
                        {LOW_BAND_HINT}
                      </p>
                    ) : null}

                    {mlCues.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                          Local pattern cues
                        </span>
                        {mlCues.map((cue) => (
                          <span
                            key={cue}
                            className="inline-flex items-center rounded-full bg-[var(--blue-container)] text-[var(--blue-ink)] px-2.5 py-0.5 text-[11px] font-semibold"
                          >
                            {cue}
                          </span>
                        ))}
                      </div>
                    ) : null}

                    {!currentItem.isScam && liveEngineResult.band !== 'Low' ? (
                      <p className="font-coaching text-[11.5px] leading-snug text-[var(--text-secondary)]">
                        Known edge: local detection over-flagged this benign
                        notice because it mentions code or payment words in a
                        reminder (false alarm).
                      </p>
                    ) : currentItem.isScam &&
                      liveEngineResult.band === 'Low' ? (
                      <p className="font-coaching text-[11.5px] leading-snug text-[var(--text-secondary)]">
                        Known edge: local detection did not flag this phrasing —
                        another reason to always verify independently.
                      </p>
                    ) : null}
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleAdvance}
                      className={`h-10 px-5 rounded-full m3-morph active:rounded-[14px] bg-[var(--blue-solid)] text-[var(--blue-solid-ink)] text-[13px] font-semibold inline-flex items-center justify-center hover:brightness-95 cursor-pointer ${FOCUS_RING}`}
                    >
                      {stepIndex + 1 >= total ? 'See summary' : 'Next call'}
                    </button>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>

        <p className="shrink-0 text-[11px] text-[var(--text-secondary)]/80">
          Local rules + tiny ML · Progress saved only in this browser
        </p>
      </div>
    </div>
  )
}
