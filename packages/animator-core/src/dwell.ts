import { DWELL_BEATS } from './sim'

// Dwell is a UI-facing 0-100% control over the supported range (DWELL_BEATS,
// which explains the bounds), converted to/from buildSim's beats-domain
// `dwellBeats` only at the edges (PatternAnimator's buildSim call, the card
// previews, and wherever a preset's beats-domain `auto.dwell` is shown as a
// percent): the engine API itself stays in beats.
export const dwellPctToBeats = (pct: number) =>
  DWELL_BEATS.min + (pct / 100) * (DWELL_BEATS.max - DWELL_BEATS.min)

export const dwellBeatsToPct = (beats: number) =>
  ((beats - DWELL_BEATS.min) / (DWELL_BEATS.max - DWELL_BEATS.min)) * 100
