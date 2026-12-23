import { DWELL_BEATS } from './sim'

// Dwell as the UI shows it: the share of its time a hand holds a prop. A
// hand throws every second beat, so a dwell of 1.3 beats (Juggling Lab's
// default) keeps it full 65% of the time; jugglers call this the dwell
// ratio. buildSim's `dwellBeats` stays in beats: these convert at the edges
// (PatternAnimator's buildSim call, the card previews, and wherever a
// preset's beats-domain `auto.dwell` is shown as a percent).

/** The share the animator supports, in percent: DWELL_BEATS over a hand's two beats. */
export const DWELL_PCT = { min: (DWELL_BEATS.min / 2) * 100, max: (DWELL_BEATS.max / 2) * 100 }

export const dwellPctToBeats = (pct: number) =>
  Math.min(DWELL_BEATS.max, Math.max(DWELL_BEATS.min, (pct / 100) * 2))

export const dwellBeatsToPct = (beats: number) => (beats / 2) * 100
