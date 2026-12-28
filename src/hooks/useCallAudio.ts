import { useCallback, useEffect, useRef, useState } from 'react'

export type AudioStatus =
  | 'idle'
  | 'loading'
  | 'playing'
  | 'ended'
  | 'blocked'
  | 'unavailable'

export interface UseCallAudioParams {
  src: string
  shouldPlay: boolean
  isMuted: boolean
  replayKey: number
  onTurnAudioEnded?: () => void
}

const FALLBACK_ADVANCE_MS = 2800

function getErrorName(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) return null
  if ('name' in error && typeof error.name === 'string') return error.name
  return null
}

function isNotAllowedError(error: unknown): boolean {
  return getErrorName(error) === 'NotAllowedError'
}

function isAbortError(error: unknown): boolean {
  return getErrorName(error) === 'AbortError'
}

export function useCallAudio({
  src,
  shouldPlay,
  isMuted,
  replayKey,
  onTurnAudioEnded,
}: UseCallAudioParams) {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const fallbackTimerRef = useRef<number | null>(null)
  const shouldPlayRef = useRef(shouldPlay)
  const onTurnAudioEndedRef = useRef(onTurnAudioEnded)
  const [audioStatus, setAudioStatus] = useState<AudioStatus>('idle')

  useEffect(() => {
    onTurnAudioEndedRef.current = onTurnAudioEnded
  }, [onTurnAudioEnded])

  const clearFallbackTimer = useCallback(() => {
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current)
      fallbackTimerRef.current = null
    }
  }, [])

  const markUnavailable = useCallback(() => {
    setAudioStatus('unavailable')
    clearFallbackTimer()
    fallbackTimerRef.current = window.setTimeout(() => {
      fallbackTimerRef.current = null
      if (!shouldPlayRef.current) return
      onTurnAudioEndedRef.current?.()
    }, FALLBACK_ADVANCE_MS)
  }, [clearFallbackTimer])

  useEffect(() => {
    if (typeof Audio === 'undefined') return

    const audio = new Audio()
    audio.preload = 'auto'

    const handlePlaying = () => {
      if (!shouldPlayRef.current) return
      clearFallbackTimer()
      setAudioStatus('playing')
    }

    const handleEnded = () => {
      if (!shouldPlayRef.current) return
      clearFallbackTimer()
      setAudioStatus('ended')
      onTurnAudioEndedRef.current?.()
    }

    const handleError = () => {
      if (!shouldPlayRef.current) return
      markUnavailable()
    }

    audio.addEventListener('playing', handlePlaying)
    audio.addEventListener('ended', handleEnded)
    audio.addEventListener('error', handleError)
    audioRef.current = audio

    return () => {
      clearFallbackTimer()
      audio.removeEventListener('playing', handlePlaying)
      audio.removeEventListener('ended', handleEnded)
      audio.removeEventListener('error', handleError)
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
      if (audioRef.current === audio) audioRef.current = null
    }
  }, [clearFallbackTimer, markUnavailable])

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.muted = isMuted
    }
  }, [isMuted])

  useEffect(() => {
    shouldPlayRef.current = shouldPlay
    clearFallbackTimer()

    const audio = audioRef.current
    if (!audio) return

    if (!shouldPlay) {
      audio.pause()
      audio.currentTime = 0
      setAudioStatus('idle')
      return
    }

    if (!src) {
      markUnavailable()
      return
    }

    audio.pause()
    audio.src = src
    audio.currentTime = 0
    setAudioStatus('loading')

    const playPromise = audio.play()
    if (playPromise !== undefined && typeof playPromise.catch === 'function') {
      playPromise.catch((error: unknown) => {
        if (audioRef.current !== audio) return
        if (isAbortError(error)) return
        if (isNotAllowedError(error)) {
          setAudioStatus('blocked')
          return
        }
        if (shouldPlayRef.current) markUnavailable()
      })
    }
  }, [src, shouldPlay, replayKey, clearFallbackTimer, markUnavailable])

  const retryPlay = useCallback(() => {
    const audio = audioRef.current
    if (!audio || !src || !shouldPlayRef.current) return

    clearFallbackTimer()
    if (!audio.getAttribute('src')) {
      audio.src = src
      audio.currentTime = 0
    }
    setAudioStatus('loading')

    const playPromise = audio.play()
    if (playPromise !== undefined && typeof playPromise.catch === 'function') {
      playPromise.catch((error: unknown) => {
        if (audioRef.current !== audio) return
        if (isAbortError(error)) return
        if (isNotAllowedError(error)) {
          setAudioStatus('blocked')
          return
        }
        if (shouldPlayRef.current) markUnavailable()
      })
    }
  }, [src, clearFallbackTimer, markUnavailable])

  return {
    audioStatus,
    isSpeaking: audioStatus === 'playing',
    retryPlay,
  }
}
