// How fast a run was juggled, in catches per second, from the rhythm of its
// onsets. This is what turns a run's duration into "about N catches" without
// having to hear every single catch: a quiet catch lowers one peak, it does
// not change the beat.
//
// The estimate is the first strong peak of the onset strength's
// autocorrelation. The sums are kept running, so a run of any length costs
// the same few numbers.

import { FRAME_SEC } from './features.ts'

/** The fastest and slowest rhythm looked for: 10 down to 0.9 catches a second. */
const MIN_LAG = 6 // stays above SPREAD + 1, so a hump never reaches lag 0
const MAX_LAG = 70
/** How fast the onset strength's running mean follows it. */
const MEAN_RATE = 0.05
/** A peak this close to the strongest one wins if it is at a shorter lag: two
 *  catches apart correlates about as well as one apart, and one is the beat. */
const PEAK_SHARE = 0.8
/** Lags on each side of a peak that count as part of it. */
const SPREAD = 2
/** Below this correlation there is no rhythm to speak of. */
const MIN_CORRELATION = 0.1

export class TempoEstimator {
  private readonly recent = new Float64Array(MAX_LAG + 1)
  private readonly sums = new Float64Array(MAX_LAG + 1)
  private count = 0
  private mean = 0

  /** Feed one frame's onset strength (FeatureExtractor's second argument). */
  push(onset: number): void {
    if (this.count === 0) this.mean = onset
    this.mean += MEAN_RATE * (onset - this.mean)
    const x = Math.max(0, onset - this.mean)
    const size = this.recent.length
    this.recent[this.count % size] = x
    const reach = Math.min(this.count, MAX_LAG)
    for (let lag = 0; lag <= reach; lag++) {
      this.sums[lag] += x * this.recent[(this.count - lag) % size]
    }
    this.count += 1
  }

  /** Catches per second, or null when the frames so far show no rhythm. */
  catchesPerSecond(): number | null {
    // A rhythm has to repeat within the frames heard to be measured. A peak is
    // compared with the hump one lag further out, which has to stay within
    // the lags kept (MAX_LAG).
    const maxLag = Math.min(MAX_LAG - 1, Math.floor(this.count / 2)) - SPREAD
    if (maxLag <= MIN_LAG || this.sums[0] === 0) return null
    const energy = this.sums[0] / this.count
    const r = (lag: number) => Math.max(0, this.sums[lag] / (this.count - lag) / energy)
    // Catches are never exactly evenly spaced, so a beat shows as a hump a
    // few lags wide: weigh a lag by the whole hump around it.
    const hump = (lag: number) => {
      let sum = 0
      for (let d = -SPREAD; d <= SPREAD; d++) sum += r(lag + d)
      return sum
    }

    const peaks: number[] = []
    let strongest = 0
    for (let lag = MIN_LAG; lag <= maxLag; lag++) {
      const here = hump(lag)
      if (here > hump(lag - 1) && here >= hump(lag + 1)) {
        peaks.push(lag)
        strongest = Math.max(strongest, here)
      }
    }
    if (strongest < MIN_CORRELATION) return null
    const lag = peaks.find((p) => hump(p) >= PEAK_SHARE * strongest)!
    // The beat is the hump's centre of mass, which falls between frames.
    let weighted = 0
    for (let d = -SPREAD; d <= SPREAD; d++) weighted += (lag + d) * r(lag + d)
    return 1 / ((weighted / hump(lag)) * FRAME_SEC)
  }
}
