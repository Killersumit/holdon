import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  BASE_RISK_SCORE,
  analyzeUserReply,
  scoreTurn,
} from './engine/riskEngine'
import type { ConceptId, TacticTag } from './engine/riskEngine'
import {
  getScenarioById,
  getShuffledPublicChoices,
} from './data/scenarios'
import type { Scenario } from './data/scenarios'
import { CoachingPanel } from './components/CoachingPanel'
import { HowItWorksSections } from './components/HowItWorksSections'
import { LimitationsPage } from './components/LimitationsPage'
import { LiveTestDrawer } from './components/LiveTestDrawer'
import { PhoneStage } from './components/PhoneStage'
import { SelfCheckDrawer } from './components/SelfCheckDrawer'
import type {
  CallStatus,
  ConsentState,
  TranscriptMatch,
  UserReplyRecord,
} from './components/PhoneStage'
import { TopBar } from './components/TopBar'
import { FOCUS_RING } from './components/ui'
import { useCallAudio } from './hooks/useCallAudio'

interface TurnMlMeta {
  applied: boolean
  cues: string[]
}

interface CallProgress {
  riskScore: number
  seenTags: TacticTag[]
  seenConceptIds: ConceptId[]
  allMatches: TranscriptMatch[]
  mlByTurn: Record<string, TurnMlMeta>
  exposedItems: string[]
  userReplies: UserReplyRecord[]
  visitedTurnIds: string[]
  lastOutcomeNote?: string
  endedSafely?: boolean
}

type Route = '/' | '/limitations'

function readRoute(): Route {
  if (typeof window === 'undefined') return '/'
  const pathname = window.location.pathname
  return pathname === '/limitations' || pathname === '/limitations/'
    ? '/limitations'
    : '/'
}

function scoreFreshScenario(scenario: Scenario): CallProgress {
  const firstTurn =
    scenario.turns.find((turn) => turn.id === scenario.initialTurnId) ??
    scenario.turns[0]
  const result = scoreTurn(
    firstTurn.transcript,
    BASE_RISK_SCORE,
    [],
    { previousConceptIds: [] },
  )

  return {
    riskScore: result.score,
    seenTags: result.nextSeenTags,
    seenConceptIds: result.nextConceptIds ?? [],
    allMatches: result.matches.map((match) => ({
      ...match,
      turnId: firstTurn.id,
      turnNumber: firstTurn.turnNumber,
    })),
    mlByTurn: result.ml
      ? {
          [firstTurn.id]: {
            applied: result.ml.applied,
            cues: result.ml.cues,
          },
        }
      : {},
    exposedItems: [],
    userReplies: [],
    visitedTurnIds: [firstTurn.id],
    lastOutcomeNote: undefined,
    endedSafely: undefined,
  }
}

function scoreIntoProgress(
  progress: CallProgress,
  turn: Scenario['turns'][number],
): CallProgress {
  const result = scoreTurn(
    turn.transcript,
    progress.riskScore,
    progress.seenTags,
    { previousConceptIds: progress.seenConceptIds },
  )

  return {
    riskScore: result.score,
    seenTags: result.nextSeenTags,
    seenConceptIds: result.nextConceptIds ?? progress.seenConceptIds,
    allMatches: [
      ...progress.allMatches,
      ...result.matches.map((match) => ({
        ...match,
        turnId: turn.id,
        turnNumber: turn.turnNumber,
      })),
    ],
    mlByTurn: result.ml
      ? {
          ...progress.mlByTurn,
          [turn.id]: {
            applied: result.ml.applied,
            cues: result.ml.cues,
          },
        }
      : progress.mlByTurn,
    exposedItems: progress.exposedItems,
    userReplies: progress.userReplies,
    visitedTurnIds: progress.visitedTurnIds,
    lastOutcomeNote: progress.lastOutcomeNote,
    endedSafely: progress.endedSafely,
  }
}

export default function App() {
  const [route, setRoute] = useState<Route>(readRoute)
  const [scenarioId, setScenarioId] = useState<Scenario['id']>('bank-freeze')
  const scenario = useMemo(() => getScenarioById(scenarioId), [scenarioId])

  const [callStatus, setCallStatus] = useState<CallStatus>('active')
  const [consentState, setConsentState] = useState<ConsentState>('analyzing')
  const [currentTurnId, setCurrentTurnId] = useState<string>(
    scenario.initialTurnId,
  )
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const [isMuted, setIsMuted] = useState(false)
  const [showCaptions] = useState(true)
  const [replayCount, setReplayCount] = useState(0)
  const [liveTestOpen, setLiveTestOpen] = useState(false)
  const [selfCheckOpen, setSelfCheckOpen] = useState(false)
  const [progress, setProgress] = useState<CallProgress>(() =>
    scoreFreshScenario(scenario),
  )
  const [mobilePreview, setMobilePreview] = useState(false)

  const currentTurn =
    scenario.turns.find((turn) => turn.id === currentTurnId) ??
    scenario.turns[0]

  const publicChoices = useMemo(
    () => getShuffledPublicChoices(currentTurn),
    [currentTurn],
  )

  const currentMatches = useMemo(
    () =>
      progress.allMatches
        .filter((match) => match.turnId === currentTurn.id)
        .map(({ phrase, tag, points, isRepeat, start, end }) => ({
          phrase,
          tag,
          points,
          isRepeat,
          start,
          end,
        })),
    [progress.allMatches, currentTurn.id],
  )

  const currentMl = progress.mlByTurn[currentTurn.id]

  const {
    audioStatus,
    isSpeaking,
    retryPlay,
  } = useCallAudio({
    src: currentTurn.audioSrc,
    shouldPlay:
      callStatus === 'active' &&
      consentState !== 'known' &&
      !liveTestOpen &&
      !selfCheckOpen,
    isMuted,
    replayKey: replayCount,
  })

  const resetCallState = useCallback((nextScenario: Scenario) => {
    setCallStatus('idle')
    setConsentState('pending')
    setCurrentTurnId(nextScenario.initialTurnId)
    setElapsedSeconds(0)
    setIsMuted(false)
    setProgress(scoreFreshScenario(nextScenario))
  }, [])

  useEffect(() => {
    if (callStatus !== 'active') return
    const intervalId = window.setInterval(() => {
      setElapsedSeconds((seconds) => seconds + 1)
    }, 1000)
    return () => window.clearInterval(intervalId)
  }, [callStatus])

  useEffect(() => {
    const handlePopState = () => setRoute(readRoute())
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  const navigateTo = useCallback((to: Route) => {
    if (window.location.pathname !== to) {
      window.history.pushState({}, '', to)
    }
    setRoute(to)
    const reduceMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches
    window.scrollTo({
      top: 0,
      behavior: reduceMotion ? 'auto' : 'smooth',
    })
  }, [])

  const handleSelectScenario = (nextScenarioId: Scenario['id']) => {
    if (nextScenarioId === scenarioId) return
    const nextScenario = getScenarioById(nextScenarioId)
    setScenarioId(nextScenarioId)
    setReplayCount(0)
    setMobilePreview(false)
    resetCallState(nextScenario)
  }

  const handleStartCall = () => {
    setCallStatus('active')
    setConsentState('pending')
    setCurrentTurnId(scenario.initialTurnId)
    setElapsedSeconds(0)
    setIsMuted(false)
    setReplayCount((count) => count + 1)
    setProgress(scoreFreshScenario(scenario))
  }

  const handleEndCall = () => {
    if (callStatus !== 'active') return
    setCallStatus('ended')
  }

  const handleConsentKnown = () => {
    setConsentState('known')
  }

  const handleConsentAnalyze = () => {
    setConsentState('analyzing')
    if (audioStatus === 'blocked') retryPlay()
  }

  const handleResumeProtection = () => {
    setConsentState('analyzing')
  }

  const handleToggleMute = () => {
    setIsMuted((muted) => !muted)
  }

  const handleReplay = () => {
    if (callStatus !== 'active') return
    if (audioStatus === 'blocked') retryPlay()
    setReplayCount((count) => count + 1)
  }

  const handleSelectChoice = (choiceId: string) => {
    if (callStatus !== 'active') return

    const choice = currentTurn.choices.find((item) => item.id === choiceId)
    if (!choice) return

    const addExposure = (previous: CallProgress): CallProgress => {
      if (!choice.exposes) return previous
      if (previous.exposedItems.includes(choice.exposes)) return previous
      return {
        ...previous,
        exposedItems: [...previous.exposedItems, choice.exposes],
      }
    }

    const applyEndOutcome = (previous: CallProgress): CallProgress => ({
      ...addExposure(previous),
      lastOutcomeNote: choice.outcomeNote,
      endedSafely: choice.endsSafely,
    })

    if (choice.nextTurnId === 'end') {
      setProgress(applyEndOutcome)
      setCallStatus('ended')
      return
    }

    const nextTurn = scenario.turns.find(
      (turn) => turn.id === choice.nextTurnId,
    )

    if (!nextTurn) {
      setProgress(applyEndOutcome)
      setCallStatus('ended')
      return
    }

    setProgress((previous) => {
      const withExposure = addExposure(previous)
      const nextProgress = scoreIntoProgress(withExposure, nextTurn)
      return {
        ...nextProgress,
        visitedTurnIds: nextProgress.visitedTurnIds.includes(nextTurn.id)
          ? nextProgress.visitedTurnIds
          : [...nextProgress.visitedTurnIds, nextTurn.id],
      }
    })
    setCurrentTurnId(nextTurn.id)
    setReplayCount((count) => count + 1)
  }

  const handleCustomReply = (rawText: string) => {
    if (callStatus !== 'active') return

    const text = rawText.trim()
    if (!text) return

    const analysis = analyzeUserReply(text)
    const userReply: UserReplyRecord = {
      id: `${currentTurn.id}-custom-${progress.userReplies.length + 1}`,
      turnId: currentTurn.id,
      turnNumber: currentTurn.turnNumber,
      text,
      analysis,
    }

    const addReplyAndExposure = (previous: CallProgress): CallProgress => {
      const nextExposedItems = [...previous.exposedItems]
      for (const mistake of analysis.mistakes) {
        if (
          mistake.exposedItem &&
          !nextExposedItems.includes(mistake.exposedItem)
        ) {
          nextExposedItems.push(mistake.exposedItem)
        }
      }
      return {
        ...previous,
        exposedItems: nextExposedItems,
        userReplies: [...previous.userReplies, userReply],
      }
    }

    const isExplicitSafeExit =
      analysis.verdict === 'safe' &&
      analysis.safeSignals.some(
        (signal) =>
          signal === 'Hanging up' ||
          signal === 'Verifying independently on your own' ||
          signal === 'Involving family or someone you trust',
      )

    const firstMistakeNote =
      analysis.mistakes.find(
        (mistake) => mistake.kind === 'credential_leak',
      )?.warning ?? analysis.mistakes[0]?.warning

    if (isExplicitSafeExit) {
      setProgress((previous) => ({
        ...addReplyAndExposure(previous),
        lastOutcomeNote: analysis.coachingNote,
        endedSafely: true,
      }))
      setCallStatus('ended')
      return
    }

    const currentIndex = scenario.turns.findIndex(
      (turn) => turn.id === currentTurn.id,
    )
    const nextTurn = scenario.turns[currentIndex + 1]

    if (!nextTurn) {
      setProgress((previous) => ({
        ...addReplyAndExposure(previous),
        lastOutcomeNote: firstMistakeNote ?? analysis.coachingNote,
        endedSafely:
          analysis.verdict === 'safe' ? true : previous.endedSafely,
      }))
      setCallStatus('ended')
      return
    }

    setProgress((previous) => {
      const withReply = addReplyAndExposure(previous)
      const nextProgress = scoreIntoProgress(withReply, nextTurn)
      return {
        ...nextProgress,
        visitedTurnIds: nextProgress.visitedTurnIds.includes(nextTurn.id)
          ? nextProgress.visitedTurnIds
          : [...nextProgress.visitedTurnIds, nextTurn.id],
      }
    })
    setCurrentTurnId(nextTurn.id)
    setReplayCount((count) => count + 1)
  }

  const handleResetCall = () => {
    setReplayCount(0)
    setMobilePreview(false)
    resetCallState(scenario)
  }

  const handleToggleMobilePreview = () => {
    setMobilePreview((current) => !current)
  }

  const handleOpenLiveTest = () => {
    setLiveTestOpen(true)
  }

  const handleOpenSelfCheck = () => {
    setSelfCheckOpen(true)
  }

  const handleOpenHowItWorks = () => {
    const scrollToSection = () => {
      const target = document.getElementById('how-it-works')
      if (!target) return
      const reduceMotion = window.matchMedia(
        '(prefers-reduced-motion: reduce)',
      ).matches
      target.scrollIntoView({
        behavior: reduceMotion ? 'auto' : 'smooth',
        block: 'start',
      })
    }

    if (route !== '/') {
      navigateTo('/')
      window.setTimeout(scrollToSection, 120)
      return
    }

    scrollToSection()
  }

  const topBar = (
    <TopBar
      selectedScenarioId={scenarioId}
      onSelectScenario={handleSelectScenario}
      onOpenLiveTest={handleOpenLiveTest}
      onOpenSelfCheck={handleOpenSelfCheck}
      onResetCall={handleResetCall}
      onOpenHowItWorks={handleOpenHowItWorks}
      onNavigate={navigateTo}
    />
  )

  return (
    <div className="bg-[var(--bg-canvas)] text-[var(--text-primary)] min-h-dvh flex flex-col">
      {route === '/limitations' ? (
        <>
          {topBar}
          <LimitationsPage onNavigate={navigateTo} />
        </>
      ) : (
        <>
          <div className="min-h-[100dvh] flex flex-col">
            {topBar}

            <main className="max-w-5xl mx-auto w-full px-4 sm:px-6 py-2 flex-1 flex items-center justify-center">
          <div
            className={`w-full flex flex-col lg:flex-row items-center lg:items-stretch justify-center gap-6 lg:h-[min(610px,calc(100dvh-64px))] lg:min-h-[530px] transition-[gap] duration-[420ms] ease-[cubic-bezier(0.32,0.72,0,1)] ${
              mobilePreview ? 'lg:gap-0' : 'lg:gap-8'
            }`}
          >
            <div className="w-full lg:w-[290px] shrink-0 lg:h-full flex flex-col items-center">
              <div className="w-full lg:flex-1 lg:min-h-0 flex justify-center">
                <PhoneStage
                  scenario={scenario}
                  currentTurn={currentTurn}
                  callStatus={callStatus}
                  consentState={consentState}
                  elapsedSeconds={elapsedSeconds}
                  isMuted={isMuted}
                  isSpeaking={isSpeaking}
                  audioStatus={audioStatus}
                  showCaptions={showCaptions}
                  riskScore={progress.riskScore}
                  matches={currentMatches}
                  choices={publicChoices}
                  onSelectChoice={handleSelectChoice}
                  onSubmitCustomReply={handleCustomReply}
                  allMatches={progress.allMatches}
                  visitedTurnIds={progress.visitedTurnIds}
                  exposedItems={progress.exposedItems}
                  userReplies={progress.userReplies}
                  lastOutcomeNote={progress.lastOutcomeNote}
                  endedSafely={progress.endedSafely}
                  isCompactMode={mobilePreview}
                  onStartCall={handleStartCall}
                  onEndCall={handleEndCall}
                  onConsentKnown={handleConsentKnown}
                  onConsentAnalyze={handleConsentAnalyze}
                  onResumeProtection={handleResumeProtection}
                  onToggleMute={handleToggleMute}
                  onReplay={handleReplay}
                  onOpenLiveTest={handleOpenLiveTest}
                />
              </div>

              {mobilePreview ? (
                <button
                  type="button"
                  onClick={handleToggleMobilePreview}
                  className={`hidden lg:flex mt-3 h-9 px-4 rounded-full m3-morph active:rounded-[14px] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--blue-container)] hover:text-[var(--blue-ink)] text-[12.5px] font-semibold shadow-[0_2px_8px_rgba(0,0,0,0.06)] items-center gap-1.5 cursor-pointer shrink-0 ${FOCUS_RING}`}
                >
                  <svg
                    width="12"
                    height="12"
                    viewBox="0 0 14 14"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M8.5 2.5L4 7L8.5 11.5"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  Split view
                </button>
              ) : null}
            </div>

            <div
              className={`hidden lg:flex lg:flex-col min-w-0 bg-[var(--bg-surface)] rounded-[32px] p-6 sm:p-7 lg:h-full transition-[max-width,flex-grow,flex-basis,padding,opacity] duration-[420ms] ease-[cubic-bezier(0.32,0.72,0,1)] ${
                mobilePreview
                  ? 'lg:max-w-0 lg:flex-[0_0_0px] lg:p-0 lg:opacity-0 lg:overflow-hidden lg:pointer-events-none'
                  : 'lg:flex-1 lg:max-w-[900px] lg:opacity-100'
              }`}
            >
              <CoachingPanel
                scenario={scenario}
                currentTurn={currentTurn}
                callStatus={callStatus}
                consentState={consentState}
                riskScore={progress.riskScore}
                matches={currentMatches}
                mlCues={currentMl?.cues}
                mlApplied={currentMl?.applied}
                choices={publicChoices}
                mobilePreview={mobilePreview}
                allMatches={progress.allMatches}
                visitedTurnIds={progress.visitedTurnIds}
                exposedItems={progress.exposedItems}
                userReplies={progress.userReplies}
                lastOutcomeNote={progress.lastOutcomeNote}
                endedSafely={progress.endedSafely}
                onStartCall={handleStartCall}
                onSelectChoice={handleSelectChoice}
                onSubmitCustomReply={handleCustomReply}
                onEndCall={handleEndCall}
                onConsentKnown={handleConsentKnown}
                onConsentAnalyze={handleConsentAnalyze}
                onResumeProtection={handleResumeProtection}
                onToggleMobilePreview={handleToggleMobilePreview}
              />
            </div>
          </div>
            </main>
          </div>

          <HowItWorksSections
            onNavigate={navigateTo}
            onOpenSelfCheck={handleOpenSelfCheck}
          />
        </>
      )}

      <LiveTestDrawer
        open={liveTestOpen}
        onClose={() => setLiveTestOpen(false)}
      />
      <SelfCheckDrawer
        open={selfCheckOpen}
        onClose={() => setSelfCheckOpen(false)}
      />
    </div>
  )
}
