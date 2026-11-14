// React binding for the juggling audio counter: owns the microphone's
// lifecycle and surfaces what the detector hears as React state. All the
// listening logic lives in @gojuggle/audio-tracker-core; this file only wires
// it to React and the browser.

import { useCallback, useEffect, useRef, useState } from 'react'
import { MicrophoneCapture, RunDetector, type DetectedRun } from '@gojuggle/audio-tracker-core'
import { analyzeAudioFile } from './analyzeFile'

/** One completed run of juggling, as the counter lists it. */
export interface AudioRun {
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
}

export function useAudioCounter(opts: UseAudioCounterOptions = {}): AudioCounterState {
  const { onRun } = opts

  const [isRecording, setIsRecording] = useState(false)
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [isJuggling, setIsJuggling] = useState(false)
  const [elapsedSec, setElapsedSec] = useState(0)
  const [catchesPerSecond, setCatchesPerSecond] = useState<number | null>(null)
  const [runs, setRuns] = useState<AudioRun[]>([])
  const [micError, setMicError] = useState<string | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [pattern, setPatternState] = useState('')

  const captureRef = useRef<MicrophoneCapture | null>(null)
  const detectorRef = useRef<RunDetector | null>(null)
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

  const addRuns = useCallback((detected: DetectedRun[]) => {
    if (detected.length === 0) return
    const added = detected.map((run): AudioRun => ({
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
        if (e.type === 'runEnded') addRuns([e.run])
      }
      const runStart = detector.runStart
      setIsJuggling(runStart != null)
      // Whole seconds are all the display shows, so that is all React hears of.
      setElapsedSec(runStart == null ? 0 : Math.floor(detector.time - runStart))
      const rate = detector.catchesPerSecond
      setCatchesPerSecond(rate == null ? null : Math.round(rate * 10) / 10)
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
  }, [handle])

  const start = useCallback(async () => {
    if (captureRef.current) return
    setMicError(null)
    const capture = new MicrophoneCapture()
    const detector = new RunDetector()
    captureRef.current = capture
    detectorRef.current = detector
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
        addRuns(await analyzeAudioFile(file))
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
  }
}
