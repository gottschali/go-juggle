import type { Sim, Vec3, WaitingProp } from '@gojuggle/animator-core'
import type { AnimatorSettings } from './animatorSettings'

// What a card's preview is made of: shared by the building of it, in a worker
// (buildPreview.ts), and the drawing (patternPreview.ts, PatternPreview.tsx).

/**
 * What a preview takes of the animator's settings: how the hands move and
 * the throws are made (motionSettingsOf), and how fast.
 */
export type PreviewMotion = Pick<
  AnimatorSettings,
  'preset' | 'modifiers' | 'choreo' | 'style' | 'throwStyles' | 'rules' | 'dwellPct' | 'tempo'
> &
  // drawn, not built: only the clubs' turns read it
  Partial<Pick<AnimatorSettings, 'spin'>>

// Room below the lowest ball for the hand drawn under it, in ball radii
// (PatternPreview draws the hand 1.1 radii down, 0.3 thick either way).
export const HAND_ROOM = 1.5
// Half a hand's width, in ball radii: the room either side of the widest
// ball or hand.
export const HAND_HALF_WIDTH = 1.4

// The view spreads the pattern across by this much: balls drawn as large as
// a preview draws them would run into each other in a cascade's narrow
// middle, its hands too close together for them.
export const SPREAD = 1.5

/** A preview ready to draw. Plain data, as it comes from the worker. */
export interface PreviewModel {
  sim: Sim
  /** Square view box in cm: x across, y down (minus the height). */
  view: { x: number; y: number; size: number }
  ballR: number
  /** How much wider than the juggler's the pattern is drawn (SPREAD, or 1 beside a figure). */
  spread: number
  /** Each ball's site orbit, for its color. */
  orbits: number[]
  /** How each ball waits in a hand when the pattern is played from its start. */
  waiting: WaitingProp[]
  /** The pace it was built at (beats/s), which it plays back at. */
  tempo: number
  /** Where each hand rests, for one that never throws. */
  rest: Vec3[]
}
