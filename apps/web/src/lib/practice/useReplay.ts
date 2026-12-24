import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'

/** One frame, at the 30 frames a second the camera is asked for. */
export const FRAME = 1 / 30

export type Range = readonly [start: number, end: number]

export interface Replay {
  /** The `<video>` that plays the replay: give it to the element. */
  videoRef: RefObject<HTMLVideoElement | null>
  /** The stretch looped, in whole seconds from the start of the replay. */
  range: Range
  /** Where the picture is, seconds from the start of the replay. */
  head: number
  playing: boolean
  speed: number
  loop: boolean
  setSpeed: (speed: number) => void
  setLoop: (loop: boolean) => void
  togglePlay: () => void
  /** Moves the head to a time, pausing, clamped to the replay. */
  seek: (time: number) => void
  /** Moves the head by an amount, pausing. */
  step: (by: number) => void
  /** Moves the head within the range, without pausing: a drag on the timeline. */
  scrub: (time: number) => void
  setRange: (range: Range) => void
  /** The range's start at the head, floored to a whole second. */
  startHere: () => void
  /** The range's end at the head, ceiled to a whole second. */
  endHere: () => void
  toStart: () => void
  /** A new range, with the head at its start: a run picked. */
  select: (range: Range) => void
  selectAll: () => void
}

/** The range a replay starts with: its last `delay` seconds, from a whole second. */
const firstRange = (duration: number, delay: number): Range => [
  Math.max(0, Math.floor(duration - delay)),
  Math.max(1, duration),
]

/**
 * Plays a replay's video between a start and an end, as the timeline's
 * handles say, at the speed chosen, looping or stopping at the end. A new
 * replay (a new `replayId`) starts at the last `delay` seconds, from a
 * whole second: what the juggler was waiting to see.
 */
export function useReplay(
  replayId: string | undefined,
  duration: number,
  delay: number,
  start: {
    /** The range a new replay starts with, in place of the last `delay` seconds. */
    range?: Range
    playing?: boolean
    speed?: number
    loop?: boolean
  } = {},
): Replay {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [range, setRangeState] = useState<Range>(() => start.range ?? firstRange(duration, delay))
  const [head, setHead] = useState(range[0])
  const [playing, setPlaying] = useState(start.playing ?? true)
  const [speed, setSpeed] = useState(start.speed ?? 0.5)
  const [loop, setLoop] = useState(start.loop ?? true)
  const [seenReplay, setSeenReplay] = useState(replayId)
  if (seenReplay !== replayId) {
    // A new replay starts again, from where its own range starts.
    setSeenReplay(replayId)
    const first = start.range ?? firstRange(duration, delay)
    setRangeState(first)
    setHead(first[0])
    setPlaying(start.playing ?? true)
  }

  // What the frame loop reads, kept current after each render.
  const latest = useRef({ range, playing, loop })
  useEffect(() => {
    latest.current = { range, playing, loop }
  })

  const ready = replayId !== undefined
  useEffect(() => {
    const el = videoRef.current
    if (ready && el) el.currentTime = latest.current.range[0]
  }, [ready, replayId])

  // The video's own clock drives the head; the range's end loops or stops it.
  useEffect(() => {
    if (!ready) return
    let frame = 0
    const tick = () => {
      frame = requestAnimationFrame(tick)
      const el = videoRef.current
      if (!el) return
      const {
        range: [from, to],
        playing: on,
        loop: again,
      } = latest.current
      if (on) {
        if (el.currentTime >= to - 0.02 || el.ended) {
          if (again) {
            el.currentTime = from
            void el.play().catch(() => undefined)
          } else {
            el.pause()
            el.currentTime = to
            setPlaying(false)
          }
        } else if (el.paused) {
          void el.play().catch(() => undefined)
        }
      } else if (!el.paused) {
        el.pause()
      }
      setHead(el.currentTime)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [ready, replayId])

  useEffect(() => {
    const el = videoRef.current
    if (el) el.playbackRate = speed
  }, [speed, replayId])

  const seekVideo = useCallback((time: number) => {
    const el = videoRef.current
    if (el) el.currentTime = time
    setHead(time)
  }, [])

  const clamp = (time: number) => Math.max(0, Math.min(duration, time))

  return {
    videoRef,
    range,
    head,
    playing,
    speed,
    loop,
    setSpeed,
    setLoop,
    togglePlay: () => {
      if (!playing && head >= range[1] - 0.02) seekVideo(range[0])
      setPlaying(!playing)
    },
    seek: (time) => {
      setPlaying(false)
      seekVideo(clamp(time))
    },
    step: (by) => {
      setPlaying(false)
      seekVideo(clamp(head + by))
    },
    scrub: (time) => seekVideo(Math.max(range[0], Math.min(range[1], time))),
    setRange: setRangeState,
    startHere: () =>
      setRangeState([Math.min(Math.floor(head), Math.floor(range[1]) - 1), range[1]]),
    endHere: () =>
      setRangeState([
        range[0],
        Math.min(Math.ceil(duration), Math.max(Math.ceil(head), range[0] + 1)),
      ]),
    toStart: () => seekVideo(range[0]),
    select: (next) => {
      setRangeState(next)
      seekVideo(next[0])
    },
    selectAll: () => {
      setRangeState([0, duration])
      seekVideo(0)
    },
  }
}
