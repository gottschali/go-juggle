import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import {
  clipThumbnails,
  muxSnapshot,
  PracticeRecorder,
  practiceSupported,
  RunWatch,
  type ClipCrop,
  type JugglingRun,
} from '@gojuggle/video-tracker-react'
import i18next from 'i18next'
import { cropRegion } from './crop'
import { POSE } from './pose'
import { lastRunEnd } from './runs'
import type { Range } from './useReplay'

export type PracticePhase = 'idle' | 'live' | 'stopped'
export type Camera = 'front' | 'back'

/** What Stop froze: the ring as a video to replay, and how to show it. */
export interface PracticeReplay {
  /** The MP4 the replay plays, from an object URL. */
  url: string
  blob: Blob
  /** Seconds. */
  duration: number
  width: number
  height: number
  /** Small pictures along the whole replay, for the timeline. */
  thumbs: string[]
  /** The runs of juggling in it, when they were found while it was filmed. */
  runs?: JugglingRun[]
  /** The range to open on: the end of the last run. Undefined when none was found by then. */
  opening?: Range
}

/** A stretch of a replay handed to the analysis. */
export interface PracticeClip {
  blob: Blob
  /** Seconds from the start of the blob. */
  start: number
  end: number
  crop?: ClipCrop
}

export const FULL_CROP: ClipCrop = { x: 0, y: 0, w: 1, h: 1 }

/** What the buffer costs in memory per minute, megabytes, at the height the camera is asked for. */
export const MB_PER_MINUTE = { 720: 30, 480: 15 }

/** The camera is asked for 480p on a phone, 720p elsewhere (ADR 0008). */
export const cameraHeight = (phone: boolean) => (phone ? 480 : 720)

export interface Practice {
  supported: boolean
  phase: PracticePhase
  /** Why the camera could not be started, if it could not. */
  error?: string
  delay: number
  setDelay: (seconds: number) => void
  /** Seconds the buffer keeps. */
  keep: number
  setKeep: (seconds: number) => void
  camera: Camera
  setCamera: (camera: Camera) => void
  mirror: boolean
  setMirror: (on: boolean) => void
  crop: ClipCrop
  setCrop: (crop: ClipCrop) => void
  /** Whether the runs are looked for while the camera films, so that Stop opens on the last one. */
  findingRuns: boolean
  setFindingRuns: (on: boolean) => void
  /** Seconds since the camera started, and how many the ring holds. */
  elapsed: number
  buffered: number
  /** Frames recorded a second, once it can be told. */
  frameRate?: number
  /** The camera's picture size once it is on. */
  size?: { width: number; height: number }
  replay?: PracticeReplay
  /** Hands the delayed view's canvas to the recorder. */
  canvasRef: (canvas: HTMLCanvasElement | null) => void
  start: () => Promise<void>
  stop: () => Promise<void>
  /** Back from the replay to the delayed view. */
  resume: () => void
  /** Turns the camera off. */
  turnOff: () => void
}

/**
 * The practice session: the camera and its ring of the last minutes, the
 * delayed view, and the replay Stop freezes. The recorder carries on while
 * a replay is watched.
 */
export function usePractice(phone: boolean): Practice {
  const supported = practiceSupported()
  const [phase, setPhase] = useState<PracticePhase>('idle')
  const [error, setError] = useState<string>()
  const [delay, setDelayState] = useState(10)
  const [keep, setKeepState] = useState(phone ? 60 : 120)
  const [camera, setCameraState] = useState<Camera>('front')
  const [mirror, setMirror] = useState(true)
  const [crop, setCrop] = useState(FULL_CROP)
  // Not on a phone yet: what it costs there in battery and frame rate is not known.
  const [findingRuns, setFindingRuns] = useState(!phone)
  const [elapsed, setElapsed] = useState(0)
  const [buffered, setBuffered] = useState(0)
  const [frameRate, setFrameRate] = useState<number>()
  const [size, setSize] = useState<{ width: number; height: number }>()
  const [replay, setReplay] = useState<PracticeReplay>()
  const recorder = useRef<PracticeRecorder>(undefined)
  const watch = useRef<RunWatch>(undefined)
  const canvas = useRef<HTMLCanvasElement | null>(null)

  const clearReplay = useCallback(() => {
    setReplay((old) => {
      if (old) URL.revokeObjectURL(old.url)
      return undefined
    })
  }, [])

  const turnOff = useCallback(() => {
    recorder.current?.stop()
    recorder.current = undefined
    clearReplay()
    setPhase('idle')
    setElapsed(0)
    setBuffered(0)
    setFrameRate(undefined)
    setSize(undefined)
  }, [clearReplay])

  // The delayed view is drawn while the camera is on and no replay hides it.
  const live = phase === 'live'
  useEffect(() => {
    const rec = recorder.current
    if (live && rec && canvas.current) rec.attach(canvas.current)
    return () => rec?.detach()
  }, [live, size])

  const canvasRef = useCallback((element: HTMLCanvasElement | null) => {
    canvas.current = element
    if (element) recorder.current?.attach(element)
  }, [])

  // The runs are looked for as long as the camera is on, replay or not:
  // the next Stop may come soon after going back to live.
  const filming = phase !== 'idle'
  const look = useEffectEvent((rec: PracticeRecorder, frame: VideoFrame, time: number) => {
    watch.current?.push(time, (ctx, w, h) => ctx.drawImage(frame, 0, 0, w, h), cropRegion(crop))
    watch.current?.forget(rec.oldest)
  })
  useEffect(() => {
    const rec = recorder.current
    if (!filming || !findingRuns || !rec) return
    let over = false
    RunWatch.start(POSE, rec).then(
      (started) => {
        if (over) return started.stop()
        watch.current = started
        rec.onFrame = (frame, time) => look(rec, frame, time)
      },
      // Without it a replay opens on its last seconds, and is looked through after.
      () => undefined,
    )
    return () => {
      over = true
      rec.onFrame = undefined
      watch.current?.stop()
      watch.current = undefined
    }
  }, [filming, findingRuns])

  // The clock and the buffer meter.
  useEffect(() => {
    if (phase === 'idle') return
    const id = setInterval(() => {
      const rec = recorder.current
      if (!rec) return
      setElapsed(rec.elapsed)
      setBuffered(rec.buffered)
      setFrameRate(rec.frameRate)
    }, 250)
    return () => clearInterval(id)
  }, [phase])

  useEffect(() => () => recorder.current?.stop(), [])

  const start = useCallback(async () => {
    setError(undefined)
    try {
      const rec = await PracticeRecorder.start({
        facing: camera === 'front' ? 'user' : 'environment',
        delay,
        keep,
        height: cameraHeight(phone),
      })
      rec.onEnded = () => {
        setError(i18next.t('practice.cameraStoppedStart'))
        turnOff()
      }
      rec.onError = (message) => {
        setError(i18next.t('practice.recordingFailedMessage', { message }))
        turnOff()
      }
      recorder.current = rec
      setSize({ width: rec.width, height: rec.height })
      setElapsed(0)
      setBuffered(0)
      setPhase('live')
    } catch (failure) {
      setError(
        failure instanceof DOMException && failure.name === 'NotAllowedError'
          ? i18next.t('practice.cameraBlockedAllow')
          : failure instanceof Error
            ? failure.message
            : String(failure),
      )
    }
  }, [camera, delay, keep, phone, turnOff])

  const stop = useCallback(async () => {
    const rec = recorder.current
    const snapshot = rec?.snapshot()
    if (!rec || !snapshot) return
    const { start: from, duration } = snapshot
    const watched = watch.current?.found(from, from + duration)
    clearReplay()
    setPhase('stopped')
    const blob = await muxSnapshot(snapshot)
    const url = URL.createObjectURL(blob)
    setReplay({
      url,
      blob,
      duration,
      width: snapshot.width,
      height: snapshot.height,
      thumbs: [],
      runs: watched?.whole ? watched.runs : undefined,
      opening: watched && lastRunEnd(watched.runs, duration),
    })
    // The strip comes a moment later: the replay does not wait for it.
    clipThumbnails(blob, phone ? 6 : 12).then(
      (thumbs) => setReplay((current) => (current?.url === url ? { ...current, thumbs } : current)),
      () => undefined,
    )
  }, [clearReplay, phone])

  const resume = useCallback(() => setPhase('live'), [])

  return {
    supported,
    phase,
    error,
    delay,
    setDelay: (seconds) => {
      setDelayState(seconds)
      recorder.current?.setDelay(seconds)
    },
    keep,
    setKeep: (seconds) => {
      setKeepState(seconds)
      recorder.current?.setKeep(seconds)
    },
    camera,
    setCamera: (next) => {
      setCameraState(next)
      // A selfie camera is shown as a mirror, the back one as it is.
      setMirror(next === 'front')
    },
    mirror,
    setMirror,
    crop,
    setCrop,
    findingRuns,
    setFindingRuns,
    elapsed,
    buffered,
    frameRate,
    size,
    replay,
    canvasRef,
    start,
    stop,
    resume,
    turnOff,
  }
}
