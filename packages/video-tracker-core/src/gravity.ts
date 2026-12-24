import { leastSquares } from './linalg'

/**
 * Gravity as one ball sees it, from the ball's own motion (the paper's
 * "accelerational observations"). A ball spends most of its time in free
 * fall, so its recent vertical accelerations pile up at the local gravity,
 * which changes with the ball's distance from the camera. The estimate is
 * the peak of a kernel density over those accelerations times a Gaussian
 * prior.
 *
 * The paper differentiates the filtered height with a Gaussian kernel; this
 * fits a parabola to a short run of raw detections, which is the same idea
 * without the filter's own gravity estimate feeding back into it.
 */
export class GravityObserver {
  private window: { t: number; y: number }[] = []
  private samples: number[] = []
  /** The last estimate, and how many samples have come in since it was made. */
  private last: { prior: number; priorSigma: number; value: number } | undefined
  private fresh = 0

  private readonly windowSec: number
  private readonly maxSamples: number

  constructor(windowSec: number, maxSamples: number) {
    this.windowSec = windowSec
    this.maxSamples = maxSamples
  }

  /** Feeds one frame: the height the ball was detected at, or undefined when it was not seen. */
  push(t: number, y: number | undefined): void {
    if (y === undefined) {
      this.window = []
      return
    }
    this.window.push({ t, y })
    // Keeps at least the five points a fit needs: at 22 frames a second or
    // fewer, five frames are wider than the age limit and would never stay.
    while (this.window.length > 5 && t - this.window[0].t > this.windowSec * 1.5)
      this.window.shift()
    const span = t - this.window[0].t
    if (this.window.length < 5 || span < this.windowSec) return
    const t0 = this.window[0].t
    const rows = this.window.map((p) => [1, p.t - t0, (p.t - t0) ** 2])
    const coef = leastSquares(
      rows,
      this.window.map((p) => p.y),
    )
    this.samples.push(2 * coef[2])
    this.fresh++
    if (this.samples.length > this.maxSamples) this.samples.shift()
  }

  /**
   * The most probable gravity given the prior and what the ball has shown so
   * far, as a measurement to filter with. Undefined when there is none to
   * give: before any sample the estimate is only the prior, and for a few
   * frames after one it is the same peak again, neither of which is news.
   */
  estimate(prior: number, priorSigma: number): number | undefined {
    if (this.samples.length === 0) return undefined
    // A few new samples among dozens barely move the peak, and finding it
    // is the costliest thing the tracker does per frame.
    const { last } = this
    if (last && last.prior === prior && last.priorSigma === priorSigma && this.fresh < 4) {
      return undefined
    }
    const bandwidth = 0.1 * prior
    let best = prior
    let bestScore = -Infinity
    const steps = 60
    for (let i = 0; i <= steps; i++) {
      const a = prior + ((i / steps) * 6 - 3) * priorSigma
      let density = 0
      for (const s of this.samples) density += Math.exp(-((a - s) ** 2) / (2 * bandwidth ** 2))
      const score =
        -((a - prior) ** 2) / (2 * priorSigma ** 2) + Math.log(density / this.samples.length + 1e-9)
      if (score > bestScore) {
        bestScore = score
        best = a
      }
    }
    this.last = { prior, priorSigma, value: best }
    this.fresh = 0
    return best
  }
}
