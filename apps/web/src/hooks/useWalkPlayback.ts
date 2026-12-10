import { useReducedMotion } from '@mantine/hooks'
import { useEffect, useState } from 'react'
import type { GraphWalk } from '../api/siteswap'

/** How long each step of a walk is shown while it plays. */
export const STEP_MS = 450

export interface WalkPlayback {
  /** How many steps of the walk have been taken, 0 to its length. */
  position: number
  /** The walk's length in steps. */
  length: number
  playing: boolean
  /** Plays from here, or from the start when the walk is over. */
  toggle: () => void
  /** Jumps to a step, and pauses there. */
  seek: (position: number) => void
}

interface Playhead {
  position: number
  playing: boolean
}

/** A new walk: played from its start when it autoplays, otherwise shown whole. */
export function startPlayhead(length: number, autoplay: boolean): Playhead {
  const play = autoplay && length > 0
  return { position: play ? 0 : length, playing: play }
}

/** Play pauses, pause plays on, and a walk that is over plays again from the start. */
export function togglePlayhead(head: Playhead, length: number): Playhead {
  if (head.playing) return { ...head, playing: false }
  return { position: head.position >= length ? 0 : head.position, playing: length > 0 }
}

/** Jumps to a step (kept within the walk) and pauses there. */
export function seekPlayhead(position: number, length: number): Playhead {
  return { position: Math.max(0, Math.min(Math.round(position), length)), playing: false }
}

/**
 * Plays a walk step by step. A new walk starts over: with `autoplay` it plays
 * at once (unless the visitor asked for less motion), otherwise it is shown
 * whole until played. The position stays at the end when it is over.
 */
export function useWalkPlayback(walk: GraphWalk | undefined, autoplay: boolean): WalkPlayback {
  const length = walk ? walk.walk.length - 1 : 0
  const reducedMotion = useReducedMotion()
  const [state, setState] = useState(() => ({
    walk,
    ...startPlayhead(length, autoplay && !reducedMotion),
  }))

  // A new walk starts over; adjusting during render avoids a frame of the old one.
  let head: Playhead = state
  if (state.walk !== walk) {
    head = startPlayhead(length, autoplay && !reducedMotion)
    setState({ walk, ...head })
  }
  const playing = head.playing && head.position < length

  useEffect(() => {
    if (!playing) return
    const timer = setTimeout(
      () => setState((s) => ({ ...s, position: Math.min(s.position + 1, length) })),
      STEP_MS,
    )
    return () => clearTimeout(timer)
  }, [playing, head.position, length])

  return {
    position: head.position,
    length,
    playing,
    toggle: () => setState((s) => ({ ...s, ...togglePlayhead(s, length) })),
    seek: (to) => setState((s) => ({ ...s, ...seekPlayhead(to, length) })),
  }
}
