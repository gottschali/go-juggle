import type { PatternAnimatorRef } from '@gojuggle/animator-react'
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { GifFrames } from '../lib/clipFrames'

// The clock of a clip beside the animation (ClipComparePanel), driving the
// animator so the two show the same moment.

/** The clip to compare with: a GIF's decoded frames, or a video file. */
export type Clip =
  | { kind: 'gif'; name: string; gif: GifFrames }
  | { kind: 'video'; name: string; url: string }

const mod = (a: number, n: number) => ((a % n) + n) % n
/** How far a video steps for a frame: most clips are 30 frames a second. */
const VIDEO_FRAME_MS = 1000 / 30

/**
 * The clip's clock, driving the animator: playing, the clip plays and the
 * animator follows it; paused, the animator shows the beat of the moment
 * shown, and again after each rebuild (`builds`). Until the period is
 * marked, a GIF's whole loop is the hands' period (`pathBeats`), and a
 * video plays at the animation's tempo from its start.
 */
export function useClipCompare(
  clip: Clip | null,
  animator: RefObject<PatternAnimatorRef | null>,
  pathBeats: number | null,
  tempo: number,
  builds: number,
  /** How fast it plays, as the animator's speed: 0.25 is a quarter speed. */
  speed = 1,
) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [t, setT] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [duration, setDuration] = useState(0)
  // the period as marked; what is not marked follows from the rest
  const [marks, setMarks] = useState<{ start?: number; end?: number; beats?: number }>({})
  // a new clip starts afresh
  const [shownClip, setShownClip] = useState(clip)
  if (shownClip !== clip) {
    setShownClip(clip)
    setT(0)
    setPlaying(false)
    setMarks({})
    setDuration(0)
  }

  const gif = clip?.kind === 'gif' ? clip.gif : null
  const { starts, loopMs } = useMemo(() => {
    const at: number[] = []
    let sum = 0
    for (const d of gif?.delays ?? []) {
      at.push(sum)
      sum += d
    }
    return { starts: at, loopMs: sum }
  }, [gif])
  const length = gif ? loopMs : duration
  let frame = 0
  while (gif && frame + 1 < starts.length && starts[frame + 1] <= t) frame++
  const frameMs = gif ? (gif.delays[frame] ?? 100) : VIDEO_FRAME_MS

  const beats = marks.beats ?? pathBeats ?? 2
  const start = marks.start ?? 0
  const end = marks.end ?? (gif ? loopMs : start + (beats / tempo) * 1000)
  const beatAt = useCallback(
    (ms: number) => (end > start ? ((ms - start) / (end - start)) * beats : 0),
    [start, end, beats],
  )
  // read by the playing loop, which keeps running while the marks change
  const beatAtRef = useRef(beatAt)
  const speedRef = useRef(speed)
  const tRef = useRef(t)
  useEffect(() => {
    beatAtRef.current = beatAt
    speedRef.current = speed
    tRef.current = t
  })

  // playing: the clip's own clock drives both, from the moment shown
  useEffect(() => {
    if (!clip || !playing) return
    const video = videoRef.current
    if (clip.kind === 'video') void video?.play()
    let raf = 0
    let last: number | null = null
    let cur = tRef.current
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      if (clip.kind === 'video') cur = (video?.currentTime ?? 0) * 1000
      else {
        if (last !== null && loopMs) cur = mod(cur + (now - last) * speedRef.current, loopMs)
        last = now
      }
      animator.current?.seekBeats(beatAtRef.current(cur))
      setT(cur)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      video?.pause()
    }
  }, [clip, playing, loopMs, animator])

  // paused: the clip and the animator at the moment shown
  useEffect(() => {
    if (!clip || playing) return
    const video = videoRef.current
    if (video && Math.abs(video.currentTime * 1000 - t) > 1) video.currentTime = t / 1000
    animator.current?.seekBeats(beatAt(t))
  }, [clip, playing, t, beatAt, builds, animator])

  // a video plays at the speed by itself (a GIF's clock above counts it in)
  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    // the default too, which a video's loading resets the rate to
    video.defaultPlaybackRate = speed
    video.playbackRate = speed
  }, [speed, clip])

  const clamp = (ms: number) => (gif ? mod(ms, loopMs || 1) : Math.min(Math.max(ms, 0), length))
  const seekTime = (ms: number) => {
    setPlaying(false)
    setT(clamp(ms))
  }
  return {
    videoRef,
    t,
    length,
    frame,
    frameMs,
    playing,
    setPlaying,
    step: (dir: 1 | -1) => {
      setPlaying(false)
      if (gif) setT(starts[mod(frame + dir, starts.length)])
      else setT(clamp(t + dir * VIDEO_FRAME_MS))
    },
    seekTime,
    /** Puts the clip at a beat of the period nearest the moment shown, as the animator's timeline picks one. */
    seekBeat: (beat: number) => {
      const span = end - start
      if (span <= 0) return
      const period = Math.floor((t - start) / span)
      seekTime(start + period * span + (mod(beat, beats) / beats) * span)
    },
    onVideoMeta: (seconds: number) => setDuration(seconds * 1000),
    start,
    end,
    beats,
    setBeats: (n: number) => setMarks((m) => ({ ...m, beats: n })),
    /** The period starts at the moment shown; it keeps its length. */
    markStart: () => setMarks((m) => ({ ...m, start: t, end: t + (end - start) })),
    /** The period ends at the moment shown (a GIF's, after its loop starts again). */
    markEnd: () => setMarks((m) => ({ ...m, end: t > start ? t : t + loopMs })),
    /** Shifts the animation against the clip by a frame: 1 back, -1 forward. */
    shift: (dir: 1 | -1) =>
      setMarks((m) => ({ ...m, start: start + dir * frameMs, end: end + dir * frameMs })),
    beat: mod(beatAt(t), Math.max(beats, 1e-9)),
  }
}

/** What the animator's own transport does to a clip shown (ClipComparePanel's ref). */
export interface ClipControls {
  togglePlay: () => void
  pause: () => void
  step: (dir: 1 | -1) => void
  seekBeat: (beat: number) => void
}
