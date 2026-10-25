import { useLocalStorage } from '@mantine/hooks'
import { useEffect, useRef, useState } from 'react'
import { playTone, resumeAudio } from '../lib/beatAudio'
import {
  countedSeconds,
  crossedTick,
  defaultDurationTimerSettings,
  loggedSeconds,
  type DurationTimerSettings,
} from '../lib/durationTimer'

/**
 * The practice timer's settings, per device (local storage) like the sound
 * they control, and shared by every timer that reads them: the stopwatch
 * beside a duration field and the zen mode both.
 */
export function useDurationTimerSettings() {
  const [stored, setStored] = useLocalStorage<Partial<DurationTimerSettings>>({
    key: 'duration-timer',
    defaultValue: defaultDurationTimerSettings,
  })
  // Fill in settings added after the stored ones were saved.
  const settings: DurationTimerSettings = { ...defaultDurationTimerSettings, ...stored }
  const setSetting = <K extends keyof DurationTimerSettings>(
    key: K,
    value: DurationTimerSettings[K],
  ) => setStored((current) => ({ ...defaultDurationTimerSettings, ...current, [key]: value }))
  return { settings, setSetting }
}

/**
 * A stopwatch for one run: started, stopped, then used or discarded. The
 * counted time has the settings' start/stop allowance taken off, ticks
 * audibly if asked to, and `result` is what a stopped run logs, or null
 * when it was too short to count.
 */
export function useRunTimer(settings: DurationTimerSettings) {
  // performance.now() when the run started; the run's length once stopped.
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [stoppedMs, setStoppedMs] = useState<number | null>(null)
  const [now, setNow] = useState(0)
  const lastCounted = useRef(0)
  // The ticking interval reads the latest settings without restarting.
  const settingsRef = useRef(settings)
  useEffect(() => {
    settingsRef.current = settings
  })

  useEffect(() => {
    if (startedAt === null) return
    const id = window.setInterval(() => {
      const t = performance.now()
      const counted = countedSeconds(t - startedAt, settingsRef.current)
      if (crossedTick(lastCounted.current, counted, settingsRef.current))
        playTone(1320, { durationMs: 90 })
      lastCounted.current = counted
      setNow(t)
    }, 100)
    return () => window.clearInterval(id)
  }, [startedAt])

  const running = startedAt !== null
  const stopped = stoppedMs !== null
  const elapsedMs = running ? Math.max(0, now - startedAt) : (stoppedMs ?? 0)

  return {
    running,
    stopped,
    counted: countedSeconds(elapsedMs, settings),
    result: stopped ? loggedSeconds(stoppedMs, settings) : null,
    start: () => {
      // Audio may only start from a user gesture.
      if (settings.ticks) resumeAudio()
      const t = performance.now()
      lastCounted.current = 0
      setStoppedMs(null)
      setNow(t)
      setStartedAt(t)
    },
    stop: () => {
      if (startedAt === null) return
      setStoppedMs(performance.now() - startedAt)
      setStartedAt(null)
    },
    reset: () => {
      setStartedAt(null)
      setStoppedMs(null)
    },
  }
}
