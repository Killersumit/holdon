import { useEffect, useRef, useState } from 'react'
import { APP_NAME } from '../config/app'
import { SCENARIOS } from '../data/scenarios'
import type { Scenario } from '../data/scenarios'
import { AppIcon } from './AppIcon'
import { HoldOnLogo } from './HoldOnLogo'
import { FOCUS_RING, useTheme } from './ui'

const SCENARIO_SHORT_LABELS: Record<Scenario['id'], string> = {
  'bank-freeze': 'Bank',
  'parcel-customs': 'Courier',
  'scholarship-fee': 'Aid',
  'hostel-fee': 'Hostel',
}

type OpenPopover = 'scenario' | 'actions' | null

export interface TopBarProps {
  selectedScenarioId: Scenario['id']
  onSelectScenario: (id: Scenario['id']) => void
  onOpenLiveTest: () => void
  onOpenSelfCheck: () => void
  onResetCall: () => void
  onOpenHowItWorks: () => void
  onNavigate: (to: '/' | '/limitations') => void
}

export function TopBar({
  selectedScenarioId,
  onSelectScenario,
  onOpenLiveTest,
  onOpenSelfCheck,
  onResetCall,
  onOpenHowItWorks,
  onNavigate,
}: TopBarProps) {
  const { theme, toggleTheme } = useTheme()
  const [openPopover, setOpenPopover] = useState<OpenPopover>(null)
  const controlsRef = useRef<HTMLDivElement | null>(null)

  const selectedScenario =
    SCENARIOS.find((scenario) => scenario.id === selectedScenarioId) ??
    SCENARIOS[0]

  useEffect(() => {
    if (!openPopover) return

    function handlePointerDown(event: PointerEvent) {
      const target = event.target
      if (
        target instanceof Node &&
        controlsRef.current &&
        !controlsRef.current.contains(target)
      ) {
        setOpenPopover(null)
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpenPopover(null)
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [openPopover])

  const controlMotion = `m3-morph active:rounded-[14px] shrink-0 ${FOCUS_RING}`
  const pillButtonBase = `h-9 px-3.5 rounded-full inline-flex items-center justify-center gap-1.5 text-[13px] font-medium ${controlMotion}`
  const idlePillClass = `${pillButtonBase} bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--blue-container)] hover:text-[var(--blue-ink)] shadow-[0_1px_2px_rgba(0,0,0,0.04)]`
  const activePillClass = `${pillButtonBase} bg-[var(--blue-container)] text-[var(--blue-ink)] shadow-[0_1px_2px_rgba(0,0,0,0.04)]`
  const iconButtonBase = `w-9 h-9 rounded-full flex items-center justify-center ${controlMotion}`
  const iconButtonClass = `${iconButtonBase} bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--blue-container)] hover:text-[var(--blue-ink)] shadow-[0_1px_2px_rgba(0,0,0,0.04)]`
  const activeIconButtonClass = `${iconButtonBase} bg-[var(--blue-container)] text-[var(--blue-ink)] shadow-[0_1px_2px_rgba(0,0,0,0.04)]`
  const popoverClass =
    'absolute top-[calc(100%+8px)] z-30 bg-[var(--bg-surface)] rounded-[24px] shadow-[0_12px_32px_rgba(0,0,0,0.10)] p-2 flex flex-col gap-1'
  const popoverItemClass = `min-h-[44px] w-full rounded-[18px] px-4 text-left text-[14px] font-medium flex items-center justify-between gap-2 shrink-0 transition ${FOCUS_RING}`

  return (
    <header className="relative z-20 h-12 max-w-5xl mx-auto w-full px-4 sm:px-6 flex items-center justify-between gap-3">
      <button
        type="button"
        onClick={() => onNavigate('/')}
        aria-label="HoldOn home"
        className={`flex items-center gap-2 min-w-0 rounded-full pr-2 cursor-pointer ${FOCUS_RING}`}
      >
        <HoldOnLogo className="w-7 h-7 shrink-0" />
        <span className="text-[17px] font-semibold tracking-[-0.02em] text-[var(--text-primary)] truncate min-w-0">
          {APP_NAME}
        </span>
      </button>

      <div
        ref={controlsRef}
        className="flex items-center gap-1 sm:gap-2 shrink-0"
      >
        <div className="relative">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={openPopover === 'scenario'}
            aria-label="Choose scenario"
            onClick={() =>
              setOpenPopover((current) =>
                current === 'scenario' ? null : 'scenario',
              )
            }
            className={
              openPopover === 'scenario' ? activePillClass : idlePillClass
            }
          >
            <span className="sm:hidden">
              {SCENARIO_SHORT_LABELS[selectedScenario.id]}
            </span>
            <span className="hidden sm:inline">
              {selectedScenario.callerName}
            </span>
            <span
              aria-hidden="true"
              className="text-[11px] leading-none opacity-70"
            >
              ▾
            </span>
          </button>

          {openPopover === 'scenario' ? (
            <div
              role="menu"
              aria-label="Scenarios"
              className={`${popoverClass} left-0 sm:left-auto sm:right-0 min-w-[220px]`}
            >
              {SCENARIOS.map((scenario) => {
                const isSelected = scenario.id === selectedScenario.id
                return (
                  <button
                    key={scenario.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isSelected}
                    onClick={() => {
                      setOpenPopover(null)
                      onSelectScenario(scenario.id)
                    }}
                    className={`${popoverItemClass} ${
                      isSelected
                        ? 'bg-[var(--blue-container)] text-[var(--blue-ink)]'
                        : 'text-[var(--text-primary)] hover:bg-[var(--bg-pill)]'
                    }`}
                  >
                    <span>{scenario.callerName}</span>
                    {isSelected ? (
                      <AppIcon
                        name="check"
                        size={16}
                        className="shrink-0 text-[var(--blue-ink)]"
                      />
                    ) : null}
                  </button>
                )
              })}
            </div>
          ) : null}
        </div>

        <button
          type="button"
          onClick={onOpenLiveTest}
          aria-label="Open live test"
          className={idlePillClass}
        >
          <AppIcon name="mic" size={17} />
          <span className="hidden sm:inline">Live test</span>
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Toggle color theme"
          aria-pressed={theme === 'dark'}
          className={iconButtonClass}
        >
          <AppIcon name={theme === 'dark' ? 'sun' : 'moon'} size={18} />
        </button>

        <div className="relative">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={openPopover === 'actions'}
            aria-label="Open menu"
            onClick={() =>
              setOpenPopover((current) =>
                current === 'actions' ? null : 'actions',
              )
            }
            className={
              openPopover === 'actions'
                ? activeIconButtonClass
                : iconButtonClass
            }
          >
            <AppIcon name="menu" size={18} />
          </button>

          {openPopover === 'actions' ? (
            <div
              role="menu"
              aria-label="Menu"
              className={`${popoverClass} right-0 min-w-[196px]`}
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenPopover(null)
                  onResetCall()
                }}
                className={`${popoverItemClass} text-[var(--text-primary)] hover:bg-[var(--bg-pill)]`}
              >
                Reset call
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenPopover(null)
                  onOpenSelfCheck()
                }}
                className={`${popoverItemClass} text-[var(--text-primary)] hover:bg-[var(--bg-pill)]`}
              >
                2-min self-check
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenPopover(null)
                  onOpenHowItWorks()
                }}
                className={`${popoverItemClass} text-[var(--text-primary)] hover:bg-[var(--bg-pill)]`}
              >
                How it works
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenPopover(null)
                  onNavigate('/limitations')
                }}
                className={`${popoverItemClass} text-[var(--text-primary)] hover:bg-[var(--bg-pill)]`}
              >
                Limitations
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  )
}
