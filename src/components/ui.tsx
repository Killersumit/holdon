import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { RiskBand } from '../engine/types'

export const LOW_BAND_HINT =
  'Still verify — local detection can miss new tricks'

export function formatBandLabel(band: RiskBand): string {
  if (band === 'Low') return 'No pattern matched'
  if (band === 'Caution') return 'Caution risk'
  return 'High risk'
}

export const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue-solid)]'

export function getStackRadius(index: number, length: number): string {
  if (length <= 1) return 'rounded-[22px]'
  if (index <= 0) return 'rounded-t-[22px] rounded-b-[6px]'
  if (index >= length - 1) return 'rounded-t-[6px] rounded-b-[22px]'
  return 'rounded-[6px]'
}

export type Theme = 'light' | 'dark'

const THEME_STORAGE_KEY = 'app-theme'

function getInitialTheme(): Theme {
  if (typeof window === 'undefined') return 'light'

  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY) === 'dark'
      ? 'dark'
      : 'light'
  } catch {
    return 'light'
  }
}

const M3_SCALLOP_PATH =
  'M 24 8.5 A 5.1 5.1 0 0 1 33.11 11.46 A 5.1 5.1 0 0 1 38.74 19.21 A 5.1 5.1 0 0 1 38.74 28.79 A 5.1 5.1 0 0 1 33.11 36.54 A 5.1 5.1 0 0 1 24 39.5 A 5.1 5.1 0 0 1 14.89 36.54 A 5.1 5.1 0 0 1 9.26 28.79 A 5.1 5.1 0 0 1 9.26 19.21 A 5.1 5.1 0 0 1 14.89 11.46 A 5.1 5.1 0 0 1 24 8.5 Z'

export interface M3ScallopBadgeProps {
  className?: string
  children?: ReactNode
}

export function M3ScallopBadge({
  className = '',
  children,
}: M3ScallopBadgeProps) {
  return (
    <span
      className={`relative inline-flex w-10 h-10 shrink-0 items-center justify-center ${className}`}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 48 48"
        className="absolute inset-0 w-full h-full"
      >
        <path d={M3_SCALLOP_PATH} fill="currentColor" />
      </svg>
      {children != null ? (
        <span className="relative z-10 inline-flex items-center justify-center">
          {children}
        </span>
      ) : null}
    </span>
  )
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(getInitialTheme)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')

    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme)
    } catch {
      // Storage can be unavailable in private or restricted contexts.
    }
  }, [theme])

  const toggleTheme = useCallback(() => {
    setTheme((current) => (current === 'dark' ? 'light' : 'dark'))
  }, [])

  return {
    theme,
    isDark: theme === 'dark',
    setTheme,
    toggleTheme,
  }
}
