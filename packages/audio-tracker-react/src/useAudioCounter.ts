// React binding for the juggling audio counter: owns the microphone's
// lifecycle and surfaces what the detector hears as React state. All the
// listening logic lives in @gojuggle/audio-tracker-core; this file only wires
// it to React and the browser.

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  MicrophoneCapture,
  NOISY_DB,
  RunDetector,
  type DetectedRun,
} from '@gojuggle/audio-tracker-core'
import { analyzeAudioFile } from './analyzeFile'

/** One completed run of juggling, as the counter lists it. */
export interface AudioRun {
  /**
   * Which recording the run was heard in: one number per microphone session
   * or uploaded file. `start` and `end` only compare within one.
   */
  source: number
  /** When the run started and ended, seconds into its recording. */
  start: number
  end: number
  /** How long the run lasted, seconds. */
  durationSec: number
  /**
   * The run's rhythm, catches per second, heard from the audio; null when no
   * rhythm stood out. `estimatedCatches` turns it into a count.
   */
  catchesPerSecond: number | null
  /** When the run ended (for an uploaded file, when it was analyzed). */
  endedAt: Date
  /** The pattern that was set when the run completed. */
  pattern: string
}

/** A run's catch count, estimated from its length and rhythm; null without a rhythm. */
export const estimatedCatches = (run: {
  durationSec: number
  catchesPerSecond: number | null
}): number | null =>
  run.catchesPerSecond == null ? null : Math.round(run.durationSec * run.catchesPerSecond)

/**
 * Two runs of one recording as the single run they were: from the start of
 * the earlier to the end of the later, the pause between them included. For
 * a run the detector cut in two at a quiet stretch. Null for runs of
 * different recordings, whose times do not compare.
 */
export function mergedRun(a: AudioRun, b: AudioRun): AudioRun | null {
  if (a.source !== b.source) return null
  const [first, second] = a.start <= b.start ? [a, b] : [b, a]
  // The rhythm of the whole is that of its parts, each by its length; a part
  // without one says nothing.
  const heard = [first, second].filter((run) => run.catchesPerSecond != null)
  const heardSec = heard.reduce((sum, run) => sum + run.durationSec, 0)
  return {
    source: first.source,
    start: first.start,
    end: second.end,
    durationSec: second.end - first.start,
    catchesPerSecond:
      heardSec > 0
        ? heard.reduce((sum, run) => sum + run.durationSec * run.catchesPerSecond!, 0) / heardSec
        : null,
    endedAt: second.endedAt,
    pattern: first.pattern || second.pattern,
  }
}

/** The warning goes away this far below NOISY_DB, so it does not flicker at the line. */
const NOISY_HYSTERESIS_DB = 3

export interface UseAudioCounterOptions {
  /** Called once per completed run (live or from an uploaded file). */
  onRun?: (run: AudioRun) => void
}

export interface AudioCounterState {
  isRecording: boolean
  /** True while an uploaded file is being decoded and analyzed. */
  isAnalyzing: boolean
  /** True while a run is in progress. */
  isJuggling: boolean
  /** Seconds the run in progress has lasted so far (0 between runs). */
  elapsedSec: number
  /** The rhythm of the run in progress, catches per second, once one is heard. */
  catchesPerSecond: number | null
  /**
   * True while recording somewhere too loud for the detector to be depended
   * on: steady noise (music, a fan, a crowd) that catches do not stand out of.
   */
  isNoisy: boolean
  /** Completed runs, in order. */
  runs: AudioRun[]
  /** Non-null after a failed start (e.g. mic permission denied). */
  micError: string | null
  /** Non-null after an upload that could not be analyzed. */
  fileError: string | null
  /** Pattern being practised, tagged onto runs as they complete. */
  pattern: string
  setPattern: (pattern: string) => void
  start: () => Promise<void>
  stop: () => void
  toggle: () => void
  /** Decode an uploaded recording and append its runs to the log. */
  analyzeFile: (file: File) => Promise<void>
  /** Remove one completed run from the log. */
  removeRun: (run: AudioRun) => void
  /**
   * Replace two runs of one recording by the one run they were (see
   * mergedRun) and return it; null when they cannot be merged.
   */
  mergeRuns: (a: AudioRun, b: AudioRun) => AudioRun | null
}

export function useAudioCounter(opts: UseAudioCounterOptions = {}): AudioCounterState {
  const { onRun } = opts

  const [isRecording, setIsRecording] = useState(false)
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [isJuggling, setIsJuggling] = useState(false)
  const [elapsedSec, setElapsedSec] = useState(0)
  const [catchesPerSecond, setCatchesPerSecond] = useState<number | null>(null)
  const [isNoisy, setIsNoisy] = useState(false)
  const [runs, setRuns] = useState<AudioRun[]>([])
  const [micError, setMicError] = useState<string | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [pattern, setPatternState] = useState('')

  const captureRef = useRef<MicrophoneCapture | null>(null)
  const detectorRef = useRef<RunDetector | null>(null)
  /** The number of the latest recording; see AudioRun.source. */
  const sourceRef = useRef(0)
  const patternRef = useRef('')
  // The latest callback, so a run completing mid-recording reaches the
  // caller's current state rather than the one from when recording began.
  const onRunRef = useRef(onRun)
  useEffect(() => {
    onRunRef.current = onRun
  })

  const setPattern = useCallback((p: string) => {
    patternRef.current = p
    setPatternState(p)
  }, [])

  const addRuns = useCallback((detected: DetectedRun[], source: number) => {
    if (detected.length === 0) return
    const added = detected.map((run): AudioRun => ({
      source,
      start: run.start,
      end: run.end,
      durationSec: run.durationSec,
      catchesPerSecond: run.catchesPerSecond,
      endedAt: new Date(),
      pattern: patternRef.current,
    }))
    setRuns((prev) => [...prev, ...added])
    for (const run of added) onRunRef.current?.(run)
  }, [])

  const handle = useCallback(
    (detector: RunDetector, events: ReturnType<RunDetector['push']>) => {
      for (const e of events) {
        if (e.type === 'runEnded') addRuns([e.run], sourceRef.current)
      }
      const runStart = detector.runStart
      setIsJuggling(runStart != null)
      // Whole seconds are all the display shows, so that is all React hears of.
      setElapsedSec(runStart == null ? 0 : Math.floor(detector.time - runStart))
      const rate = detector.catchesPerSecond
      setCatchesPerSecond(rate == null ? null : Math.round(rate * 10) / 10)
      const noise = detector.noiseDb
      setIsNoisy((was) => noise != null && noise >= NOISY_DB - (was ? NOISY_HYSTERESIS_DB : 0))
    },
    [addRuns],
  )

  const stop = useCallback(() => {
    captureRef.current?.stop()
    captureRef.current = null
    const detector = detectorRef.current
    detectorRef.current = null
    // Stopping mid-run ends the run there.
    if (detector) handle(detector, detector.flush())
    setIsRecording(false)
    setIsJuggling(false)
    setElapsedSec(0)
    setCatchesPerSecond(null)
    setIsNoisy(false)
  }, [handle])

  const start = useCallback(async () => {
    if (captureRef.current) return
    setMicError(null)
    const capture = new MicrophoneCapture()
    const detector = new RunDetector()
    captureRef.current = capture
    detectorRef.current = detector
    sourceRef.current += 1
    try {
      await capture.start((pcm) => {
        if (detectorRef.current === detector) handle(detector, detector.push(pcm))
      })
      // stop() may have run while the microphone prompt was open.
      if (captureRef.current === capture) setIsRecording(true)
    } catch (err) {
      setMicError(err instanceof Error ? err.message : String(err))
      if (captureRef.current === capture) stop()
    }
  }, [handle, stop])

  const toggle = useCallback(() => {
    if (captureRef.current) stop()
    else void start()
  }, [start, stop])

  const analyzeFile = useCallback(
    async (file: File) => {
      if (captureRef.current) stop()
      setFileError(null)
      setIsAnalyzing(true)
      try {
        sourceRef.current += 1
        const source = sourceRef.current
        addRuns(await analyzeAudioFile(file), source)
      } catch (err) {
        setFileError(err instanceof Error ? err.message : String(err))
      } finally {
        setIsAnalyzing(false)
      }
    },
    [addRuns, stop],
  )

  const removeRun = useCallback((run: AudioRun) => {
    setRuns((prev) => prev.filter((r) => r !== run))
  }, [])

  const mergeRuns = useCallback((a: AudioRun, b: AudioRun) => {
    const merged = mergedRun(a, b)
    if (!merged) return null
    // The merged run takes the earlier one's place in the list.
    setRuns((prev) => {
      const at = Math.min(prev.indexOf(a), prev.indexOf(b))
      if (at < 0) return prev
      const rest = prev.filter((r) => r !== a && r !== b)
      return [...rest.slice(0, at), merged, ...rest.slice(at)]
    })
    return merged
  }, [])

  // Release the microphone when the component unmounts.
  useEffect(
    () => () => {
      captureRef.current?.stop()
      captureRef.current = null
      detectorRef.current = null
    },
    [],
  )

  return {
    isRecording,
    isAnalyzing,
    isJuggling,
    elapsedSec,
    catchesPerSecond,
    isNoisy,
    runs,
    micError,
    fileError,
    pattern,
    setPattern,
    start,
    stop,
    toggle,
    analyzeFile,
    removeRun,
    mergeRuns,
  }
}
