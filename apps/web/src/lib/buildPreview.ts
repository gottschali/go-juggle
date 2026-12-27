import {
  buildSim,
  COLLISION_DIST_CM,
  dwellPctToBeats,
  G,
  lcm,
  sampleTrack,
  simInputFromLadder,
  waitingProps,
  type SimInput,
} from '@gojuggle/animator-core'
import { PRESETS, specFor } from '@gojuggle/animator-presets'
import type { Ladder } from '../api/types'
import { ANIMATOR_DEFAULTS, motionSettingsOf } from './animatorSettings'
import {
  HAND_HALF_WIDTH,
  HAND_ROOM,
  SPREAD,
  type PreviewModel,
  type PreviewMotion,
} from './previewModel'

// Samples a beat when looking for how low and how wide the pattern goes,
// and the slack (cm) for an extreme that falls between two samples.
const SAMPLES_PER_BEAT = 16
const SAMPLE_SLACK_CM = 1
// The narrowest view (cm), so a low pattern is not zoomed in on.
const MIN_SPAN_CM = 90
// A ball's radius as a share of the view, so it stays visible however far
// a high pattern zooms out.
const BALL_SHARE = 0.06
// With a stick figure, the pattern is drawn at the juggler's own scale, so
// the body keeps its proportions: unspread, and its balls the 3D animator's
// size, which the sim keeps from running into another. A high pattern's view
// is wide enough to make those dots, so they grow to a share of it.
const FIGURE_BALL_R = COLLISION_DIST_CM / 2
const FIGURE_BALL_SHARE = 0.02

/**
 * The sim input of vanilla throw heights, worked out here rather than read
 * from the siteswap engine: the landing page previews tricks it knows the
 * heights of without loading the wasm module (see previewQueries.heights).
 * Props, orbits and the full period are what the engine's ladder reports for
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
  // The hands are back after a span: a period, twice that when an odd one
  // swaps them.
  const span = n % 2 === 1 ? 2 * n : n
  const max = Math.max(0, ...heights)
  // Props are numbered by their first throw. The prop thrown a span later is
  // a permutation of the props; every prop is back after that many spans.
  const propAt = (beats: number) => {
    const props: number[] = []
    const landing = new Map<number, number>()
    let count = 0
    for (let b = 0; b < beats; b++) {
      const h = heights[b % n]
      if (h === 0) continue
      const prop = landing.get(b) ?? count++
      landing.set(b + h, prop)
      props[b] = prop
    }
    return props
  }
  if (max === 0) return { period: n, fullPeriod: span, throws: [] }
  const settled = propAt(3 * max + 3 * span)
  const next = new Map<number, number>()
  for (let b = max; b < max + span + max; b++) {
    if (heights[b % n] !== 0) next.set(settled[b], settled[b + span])
  }
  let spans = 1
  const seen = new Set<number>()
  for (const start of next.keys()) {
    let length = 0
    for (let p = start; !seen.has(p); p = next.get(p)!) {
      seen.add(p)
      length++
    }
    if (length > 0) spans = lcm(spans, length)
  }
  const fullPeriod = span * spans
  const props = propAt(fullPeriod)
  return {
    period: n,
    fullPeriod,
    throws: Array.from({ length: fullPeriod }, (_, beat) => beat).flatMap((beat) => {
      const height = heights[beat % n]
      return height === 0
        ? []
        : [
            {
              beat,
              hand: beat % 2,
              index: 0,
              height,
              to: (beat + height) % 2,
              prop: props[beat],
              orbit: orbitOf[beat % n],
            },
          ]
    }),
  }
}

/**
 * Builds a preview of the throw heights, or null when the animator cannot
 * draw them: no balls, or a hand path out of the juggler's reach. buildSim's
 * other warnings are left alone. A clamped dwell (a 1 held shorter than the
 * rest) is how such a pattern is juggled, and a near miss between two balls
 * (common in 645 or 975 at this tempo) is a few centimetres, not a pixel, in
 * a preview. Beside a stick figure (`figure`), the pattern keeps the
 * juggler's scale.
 */
export function buildPreview(
  input: SimInput,
  motion: PreviewMotion = ANIMATOR_DEFAULTS,
  figure = false,
): PreviewModel | null {
  const n = input.period
  if (input.throws.length === 0) return null
  const preset = motion.preset in PRESETS ? motion.preset : ANIMATOR_DEFAULTS.preset
  const { tempo } = motion
  const beatDur = 1 / tempo
  const spread = figure ? 1 : SPREAD
  const { sim, warnings } = buildSim(input, {
    dwellBeats: dwellPctToBeats(motion.dwellPct),
    spec: specFor(input, { ...motionSettingsOf(motion), preset }),
    tempo,
    // Only looped, so no longer than that takes: the default is several times the work.
    minBeats: 0,
  })
  if (warnings.some((w) => w.kind === 'reach')) return null
  if (sim.balls.length === 0) return null

  // The highest point of any flight: z(tau) = z0 + v tau - G tau^2 / 2
  // peaks at z0 + v^2 / 2G.
  let top = 0
  for (const segs of sim.ballSegs) {
    for (const seg of segs) {
      if (seg.kind !== 'flight') continue
      const T = (seg.t1 - seg.t0) * beatDur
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
      const p = sampleTrack(segs, sim.loop.start + k / SAMPLES_PER_BEAT, beatDur)
      low = Math.min(low, p[2])
      side = Math.max(side, spread * Math.abs(p[0]))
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
  const ballR = figure ? Math.max(FIGURE_BALL_R, size * FIGURE_BALL_SHARE) : size * BALL_SHARE
  const bottom = low - HAND_ROOM * ballR
  return {
    sim,
    view: { x: -size / 2, y: -(bottom + size), size },
    ballR,
    spread,
    orbits: sim.balls.map((b) => b.orbit),
    waiting: waitingProps(sim),
    tempo,
    rest: [0, 1].map((hand) => PRESETS[preset].fn(hand, 0).cat),
  }
}

/** What to build a preview of: throw heights, or a pattern's ladder, with the throws into it (`entry`) or not. */
export type PreviewSource = { heights: number[] } | { ladder: Ladder; entry: boolean }

export interface BuildRequest {
  id: number
  source: PreviewSource
  motion: PreviewMotion
  figure: boolean
}

export type BuildReply = { id: number } & ({ model: PreviewModel | null } | { error: string })

/** What the worker (buildPreview.worker.ts) does with a request. */
export function answerBuild({ id, source, motion, figure }: BuildRequest): BuildReply {
  try {
    const input =
      'heights' in source
        ? vanillaInput(source.heights)
        : simInputFromLadder(source.ladder, source.entry)
    return { id, model: buildPreview(input, motion, figure) }
  } catch (err) {
    return { id, error: err instanceof Error ? err.message : String(err) }
  }
}
