// Dwell is a UI-facing 0-100% control (docs/ANIMATOR_WORKPLAN.md's harness UX
// feedback), converted to/from buildSim's beats-domain `dwellBeats` only at
// the edges (PatternAnimator's buildSim call, and wherever a preset's
// beats-domain `auto.dwell` needs to be shown as a percent) -- the engine API
// itself stays in beats.
export const DWELL_BEATS_MIN = 0.4
export const DWELL_BEATS_MAX = 1.9

export const dwellPctToBeats = (pct: number) =>
  DWELL_BEATS_MIN + (pct / 100) * (DWELL_BEATS_MAX - DWELL_BEATS_MIN)

export const dwellBeatsToPct = (beats: number) =>
  ((beats - DWELL_BEATS_MIN) / (DWELL_BEATS_MAX - DWELL_BEATS_MIN)) * 100
