import { buildSim, G, lcm, sampleTrack, type Sim, type SimInput } from '@gojuggle/animator-core'
import { PRESETS } from '@gojuggle/animator-presets'
import { queryOptions } from '@tanstack/react-query'
import { fetchLadder, fetchSiteswapInfo } from '../api/siteswap'
import type { Ladder, SiteswapInfo } from '../api/types'

// The card preview's take on the pattern animator: animator-core's sim,
// sampled into a flat 2D view (left-right and height) instead of a three.js
// scene, so a page of cards can each show one. Same choreography, dwell and
// tempo as the full animator's embed (AnimatorSlot), so a preview moves like
// the pattern does there.
const PRESET = PRESETS.cascade
const DWELL_BEATS = 1.3
const TEMPO = 4
const BEAT_DUR = 1 / TEMPO

// Samples a beat when looking for how low and how wide the pattern goes,
// and the slack (cm) for an extreme that falls between two samples.
const SAMPLES_PER_BEAT = 16
const SAMPLE_SLACK_CM = 1
// The narrowest view (cm), so a low pattern is not zoomed in on.
const MIN_SPAN_CM = 90
// A ball's radius as a share of the view, so it stays visible however far
// a high pattern zooms out.
const BALL_SHARE = 0.06
// Room below the lowest ball for the hand drawn under it, in ball radii
// (PatternPreview draws the hand 1.1 radii down, 0.3 thick either way).
export const HAND_ROOM = 1.5
// Half a hand's width, in ball radii: the room either side of the widest
// ball or hand.
export const HAND_HALF_WIDTH = 1.4

export interface PreviewModel {
  sim: Sim
  /** Square view box in cm: x across, y down (minus the height). */
  view: { x: number; y: number; size: number }
  ballR: number
  /** Each ball's site orbit, for its color. */
  orbits: number[]
}

// animator-react has the same mapping for the full animator, but importing it
// here would pull the three.js scene into the cards' chunk.
const ladderInput = (ladder: Ladder): SimInput => ({
  period: ladder.period,
  fullPeriod: ladder.full_period,
  throws: ladder.throws.map(({ beat, height, orbit }) => ({ beat, height, orbit })),
})

/**
 * The sim input of vanilla throw heights, worked out here rather than read
 * from the siteswap engine: the landing page previews tricks it knows the
 * heights of without loading the wasm module (see previewQueries.heights).
 * The orbits and the full period are what the engine's ladder reports for
 * them, which patternPreview.test.ts checks.
 */
export function vanillaInput(heights: number[]): SimInput {
  const n = heights.length
  const orbitOf = new Array<number>(n).fill(-1)
  let orbits = 0
  for (let i = 0; i < n; i++) {
    if (orbitOf[i] !== -1 || heights[i] === 0) continue
    for (let j = i; orbitOf[j] === -1; j = (j + heights[j]) % n) orbitOf[j] = orbits
    orbits++
  }
  const throws = heights.flatMap((height, beat) =>
    height === 0 ? [] : [{ beat, height, orbit: orbitOf[beat] }],
  )
  // Follow the props from a settled beat until the same one is thrown from
  // the same place again: the hands swap each period when it is odd.
  const span = n % 2 === 1 ? 2 * n : n
  const max = Math.max(0, ...heights)
  const warm = 2 * max
  const last = warm + 2 * span
  const propAt = new Map<number, number>()
  const landing = new Map<number, number>()
  let props = 0
  const horizon = warm + (span + 1) * (n * max + 2) + max
  for (let b = 0; b < horizon; b++) {
    const h = heights[b % n]
    if (h === 0) continue
    const prop = landing.get(b) ?? props++
    landing.delete(b)
    landing.set(b + h, prop)
    propAt.set(b, prop)
  }
  let fullPeriod = span
  if (throws.length > 0) {
    // Every prop is back after at most lcm of the orbits' lengths times span.
    for (; fullPeriod < horizon - warm - max; fullPeriod += span) {
      let same = true
      for (let b = warm; b < last && same; b++) same = propAt.get(b) === propAt.get(b + fullPeriod)
      if (same) break
    }
  }
  return { period: n, fullPeriod: lcm(fullPeriod, span), throws }
}

/**
 * The throw heights the animator can draw: one solo juggler, one throw a
 * beat. Sync, multiplex and passing patterns are not animated yet (see
 * animator-react's parsePatternForAnimator).
 */
export function animatableHeights(info: SiteswapInfo): number[] | null {
  if (!info.valid || info.beats?.length !== 1) return null
  const [beats] = info.beats
  // A written 0 is a rest too, but with its text; the empty rest is the
  // beat a sync pattern inserts after each pair.
  if (beats.some((t) => (t.is_rest && t.text === '') || t.heights.length > 1)) return null
  return beats.map((t) => t.heights[0] ?? 0)
}

/**
 * Builds a preview of the throw heights, or null when the animator cannot
 * draw them: no balls, or a hand path out of the juggler's reach. buildSim's
 * other warnings are left alone. A clamped dwell (a 1 held shorter than the
 * rest) is how such a pattern is juggled, and a near miss between two balls
 * (common in 645 or 975 at this tempo) is a few centimetres, not a pixel, in
 * a preview.
 */
export function buildPreview(input: SimInput): PreviewModel | null {
  const n = input.period
  if (input.throws.length === 0) return null
  const { sim, warnings } = buildSim(input, {
    dwellBeats: DWELL_BEATS,
    choreo: PRESET.fn,
    choreoPeriod: PRESET.period,
    tempo: TEMPO,
  })
  if (warnings.some((w) => w.kind === 'reach')) return null
  if (sim.balls.length === 0) return null

  // The highest point of any flight: z(tau) = z0 + v tau - G tau^2 / 2
  // peaks at z0 + v^2 / 2G.
  let top = 0
  for (const segs of sim.ballSegs) {
    for (const seg of segs) {
      if (seg.kind !== 'flight') continue
      const T = (seg.t1 - seg.t0) * BEAT_DUR
      const v = (seg.p1[2] - seg.p0[2]) / T + (G * T) / 2
      top = Math.max(top, seg.p0[2] + (v > 0 ? (v * v) / (2 * G) : 0), seg.p1[2])
    }
  }
  // How low and how far out balls and hands go: the scoop between a catch
  // and a throw dips further for a higher throw, and swings wider for a
  // short one. The pattern repeats every 2n beats.
  let low = Infinity
  let side = 0
  for (const segs of [...sim.ballSegs, ...sim.handSegs]) {
    if (segs.length === 0) continue
    for (let k = 0; k < 2 * n * SAMPLES_PER_BEAT; k++) {
      const p = sampleTrack(segs, sim.loop.start + k / SAMPLES_PER_BEAT, BEAT_DUR)
      low = Math.min(low, p[2])
      side = Math.max(side, Math.abs(p[0]))
    }
  }
  low -= SAMPLE_SLACK_CM
  side += SAMPLE_SLACK_CM
  // A square view, centred on the juggler, from a ball's radius above the
  // top to room for a hand below the lowest point, and a hand's width
  // beyond the widest point either side.
  const size = Math.max(
    MIN_SPAN_CM,
    (top - low) / (1 - (1 + HAND_ROOM) * BALL_SHARE),
    (2 * side) / (1 - 2 * HAND_HALF_WIDTH * BALL_SHARE),
  )
  const ballR = size * BALL_SHARE
  const bottom = low - HAND_ROOM * ballR
  return {
    sim,
    view: { x: -size / 2, y: -(bottom + size), size },
    ballR,
    orbits: sim.balls.map((b) => b.orbit),
  }
}

/**
 * Writes the balls' and then the two hands' (x, y) view positions at
 * `seconds` into `out`, which holds 2 * (balls + 2) numbers. The time wraps
 * around the sim's seamless loop.
 */
export function sampleFrame(model: PreviewModel, seconds: number, out: Float64Array) {
  const { loop, ballSegs, handSegs } = model.sim
  const tB = loop.start + ((((seconds * TEMPO) % loop.len) + loop.len) % loop.len)
  let i = 0
  for (const segs of ballSegs) {
    const p = sampleTrack(segs, tB, BEAT_DUR)
    out[i++] = p[0]
    out[i++] = -p[2]
  }
  for (const [hand, segs] of handSegs.entries()) {
    // A hand that never throws (one of 4000's) waits at its catch point.
    const p = segs.length > 0 ? sampleTrack(segs, tB, BEAT_DUR) : PRESET.fn(hand, 0).cat
    out[i++] = p[0]
    out[i++] = -p[2]
  }
}

// Builds wait their turn, one per task, so a page of cards scrolling into
// view does not build every pattern in one long frame: each build is a few
// milliseconds on a laptop, several times that on a phone.
const builds: (() => void)[] = []
let pumping = false

function pump() {
  const next = builds.shift()
  if (!next) {
    pumping = false
    return
  }
  next()
  setTimeout(pump)
}

function inTurn<T>(build: () => T): Promise<T> {
  return new Promise((resolve, reject) => {
    builds.push(() => {
      try {
        resolve(build())
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)))
      }
    })
    if (!pumping) {
      pumping = true
      setTimeout(pump)
    }
  })
}

async function fetchPreview(pattern: string): Promise<PreviewModel | null> {
  const info = await fetchSiteswapInfo(pattern)
  if (!animatableHeights(info)) return null
  const ladder = await fetchLadder(pattern, 'period')
  return inTurn(() => buildPreview(ladderInput(ladder)))
}

export const previewQueries = {
  all: () => ['pattern-preview'] as const,
  /**
   * A pattern's card preview, or null when it has none. Built once: the sim
   * does not go stale, and it is compared by reference rather than walked.
   */
  model: (pattern: string) =>
    queryOptions({
      queryKey: [...previewQueries.all(), pattern],
      queryFn: () => fetchPreview(pattern),
      staleTime: Infinity,
      structuralSharing: false,
    }),
  /**
   * The preview of throw heights given directly, for a page that knows its
   * pattern ahead of time: no parsing, so no wasm module either.
   */
  heights: (heights: number[]) =>
    queryOptions({
      queryKey: [...previewQueries.all(), 'heights', heights.join(',')],
      queryFn: () => inTurn(() => buildPreview(vanillaInput(heights))),
      staleTime: Infinity,
      structuralSharing: false,
    }),
}
