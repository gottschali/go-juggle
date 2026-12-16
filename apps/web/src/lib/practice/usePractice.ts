import { useCallback, useEffect, useRef, useState } from 'react'
import {
  clipThumbnails,
  muxSnapshot,
  PracticeRecorder,
  practiceSupported,
  type ClipCrop,
} from '@gojuggle/video-tracker-react'
import i18next from 'i18next'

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
  /** Seconds since the camera started, and how many the ring holds. */
  elapsed: number
  buffered: number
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
  const [elapsed, setElapsed] = useState(0)
  const [buffered, setBuffered] = useState(0)
  const [size, setSize] = useState<{ width: number; height: number }>()
  const [replay, setReplay] = useState<PracticeReplay>()
  const recorder = useRef<PracticeRecorder>(undefined)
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

  // The clock and the buffer meter.
  useEffect(() => {
    if (phase === 'idle') return
    const id = setInterval(() => {
      const rec = recorder.current
      if (!rec) return
      setElapsed(rec.elapsed)
      setBuffered(rec.buffered)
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
        setError(
          i18next.t(
            'logs.theCameraStoppedStartItAgainToGoOn',
            'The camera stopped. Start it again to go on.',
          ),
        )
        turnOff()
      }
      rec.onError = (message) => {
        setError(
          i18next.t('logs.recordingFailedMessage', 'Recording failed: {{message}}', { message }),
        )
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
          ? i18next.t(
              'logs.theCameraIsBlockedAllowItForThisSiteIn',
              'The camera is blocked. Allow it for this site in the browser, then try again.',
            )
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
    clearReplay()
    setPhase('stopped')
    const blob = await muxSnapshot(snapshot)
    const url = URL.createObjectURL(blob)
    setReplay({
      url,
      blob,
      duration: snapshot.duration,
      width: snapshot.width,
      height: snapshot.height,
      thumbs: [],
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
    elapsed,
    buffered,
    size,
    replay,
    canvasRef,
    start,
    stop,
    resume,
    turnOff,
  }
}
