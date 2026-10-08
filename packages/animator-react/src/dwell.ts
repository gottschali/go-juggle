import { DWELL_BEATS } from '@gojuggle/animator-core'

// Dwell is a UI-facing 0-100% control over animator-core's supported range
// (DWELL_BEATS, which explains the bounds), converted to/from buildSim's
// beats-domain `dwellBeats` only at the edges (PatternAnimator's buildSim
// call, and wherever a preset's beats-domain `auto.dwell` needs to be shown
// as a percent) -- the engine API itself stays in beats.
export const DWELL_BEATS_MIN = DWELL_BEATS.min
export const DWELL_BEATS_MAX = DWELL_BEATS.max

export const dwellPctToBeats = (pct: number) =>
  DWELL_BEATS_MIN + (pct / 100) * (DWELL_BEATS_MAX - DWELL_BEATS_MIN)

export const dwellBeatsToPct = (beats: number) =>
  ((beats - DWELL_BEATS_MIN) / (DWELL_BEATS_MAX - DWELL_BEATS_MIN)) * 100
