import {
  BODY,
  buildSim,
  COLLISION_DIST_CM,
  dwellPctToBeats,
  G,
  heldEnds,
  isHalfTurned,
  landsReversed,
  lcm,
  PROP_SPINS,
  sampleTrack,
  segmentAt,
  segmentU,
  simInputFromLadder,
  spinFrame,
  spinTurns,
  swapsInLoop,
  turnOver,
  turnVec,
  type FlightSeg,
  type Preset,
  type Sim,
  type SimInput,
  type Spin,
} from '@gojuggle/animator-core'
import { PRESETS, specFor } from '@gojuggle/animator-presets'
import { queryOptions } from '@tanstack/react-query'
import { fetchLadder, fetchSiteswapInfo } from '../api/siteswap'
import type { SiteswapInfo } from '../api/types'
import { ANIMATOR_DEFAULTS, motionSettingsOf, type AnimatorSettings } from './animatorSettings'

// The card preview's take on the pattern animator: animator-core's sim,
// sampled into a flat 2D view (left-right and height) instead of a three.js
// scene, so a page of cards can each show one. The animator's default
// choreography, dwell and tempo (ANIMATOR_DEFAULTS), so a preview moves like
// the pattern does there.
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

const DEFAULT_MOTION: PreviewMotion = ANIMATOR_DEFAULTS

/** A motion as a query key: the one preview per pattern and motion. */
const motionKey = (motion: PreviewMotion) =>
  `${JSON.stringify(motionSettingsOf(motion))}/${Math.round(motion.dwellPct)}/${Math.round(motion.tempo * 10) / 10}`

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

// The view spreads the pattern across by this much: balls drawn as large as
// a preview draws them would run into each other in a cascade's narrow
// middle, its hands too close together for them.
export const SPREAD = 1.5

// With a stick figure, the pattern is drawn at the juggler's own scale, so
// the body keeps its proportions: unspread, and its balls the 3D animator's
// size, which the sim keeps from running into another. A high pattern's view
// is wide enough to make those dots, so they grow to a share of it.
const FIGURE_BALL_R = COLLISION_DIST_CM / 2
const FIGURE_BALL_SHARE = 0.02

// The time a still of the pattern stands at (a reduced-motion preview, a
// shared image): a moment into the loop, when the balls are spread over
// their arcs.
export const STILL_SECONDS = 0.3

export interface PreviewModel {
  sim: Sim
  /** Square view box in cm: x across, y down (minus the height). */
  view: { x: number; y: number; size: number }
  ballR: number
  /** How much wider than the juggler's the pattern is drawn (SPREAD, or 1 beside a figure). */
  spread: number
  /** Each ball's site orbit, for its color. */
  orbits: number[]
  /** The pace it was built at (beats/s), which it plays back at. */
  tempo: number
  /** The hand movement, for a hand that never throws. */
  preset: Preset
}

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
 * Whether the animator can draw a pattern: one solo juggler, whatever the
 * notation (vanilla, sync or multiplex). Passing is not animated yet (see
 * animator-react's parsePatternForAnimator).
 */
export const isAnimatable = (info: SiteswapInfo): boolean => info.valid && info.beats?.length === 1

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
  motion: PreviewMotion = DEFAULT_MOTION,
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
    tempo,
    preset: PRESETS[preset],
  }
}

/**
 * Each orbit's path over the seamless loop, as (x, y) view positions: the
 * track of the orbit's first ball, which passes every throw of its orbit
 * before the loop comes round.
 */
export function orbitPaths(model: PreviewModel, samplesPerBeat = 12): [number, number][][] {
  const { loop, ballSegs, balls } = model.sim
  const seen = new Set<number>()
  const paths: [number, number][][] = []
  balls.forEach((ball, i) => {
    if (seen.has(ball.orbit)) return
    seen.add(ball.orbit)
    const n = Math.ceil(loop.len * samplesPerBeat)
    paths.push(
      Array.from({ length: n + 1 }, (_, k) => {
        const p = sampleTrack(ballSegs[i], loop.start + (k / n) * loop.len, 1 / model.tempo)
        return [model.spread * p[0], -p[2]]
      }),
    )
  })
  return paths
}

/** How long the sim's seamless loop lasts, in seconds. */
export const loopSeconds = (model: PreviewModel) => model.sim.loop.len / model.tempo

/**
 * A stick figure's body in the view, at the juggler's scale (a model
 * built for a figure draws the pattern at it too): its shoulders (hand 0's, then hand 1's), the base of its
 * neck, its head (centre and radius), and its upper arm's length.
 */
export const FIGURE = (() => {
  const [r, l] = BODY.shoulders.map(([x, , z]) => [x, -z] as const)
  const head = (BODY.topZ - BODY.chinZ) / 2
  return {
    shoulders: [r, l] as const,
    neck: [0, -BODY.shoulderZ] as const,
    head: { x: 0, y: -(BODY.chinZ + head), r: head },
    upperArm: BODY.upperArm,
  }
})()

/** The sim's beat at `seconds`, wrapped around its seamless loop. */
const loopBeat = ({ sim: { loop }, tempo }: PreviewModel, seconds: number) =>
  loop.start + ((((seconds * tempo) % loop.len) + loop.len) % loop.len)

/**
 * Writes the balls' and then the two hands' (x, y) view positions at
 * `seconds` into `out`, which holds 2 * (balls + 2) numbers. The time wraps
 * around the sim's seamless loop.
 */
export function sampleFrame(model: PreviewModel, seconds: number, out: Float64Array) {
  const { ballSegs, handSegs } = model.sim
  const { tempo, preset } = model
  const beatDur = 1 / tempo
  const tB = loopBeat(model, seconds)
  let i = 0
  for (const segs of ballSegs) {
    const p = sampleTrack(segs, tB, beatDur)
    out[i++] = model.spread * p[0]
    out[i++] = -p[2]
  }
  for (const [hand, segs] of handSegs.entries()) {
    // A hand that never throws (one of 4000's) waits at its catch point.
    const p = segs.length > 0 ? sampleTrack(segs, tB, beatDur) : preset.fn(hand, 0).cat
    out[i++] = model.spread * p[0]
    out[i++] = -p[2]
  }
}

// The ends each club is held by, worked out once for a model and its spin.
const endsOf = new WeakMap<PreviewModel, { spin: Spin; clubs: ClubEnds[] }>()
type ClubEnds = { ends: ReturnType<typeof heldEnds>; swaps: boolean }

/**
 * Which end a club thrown with half turns is held by: caught the wrong way
 * round after one, it stays so until the next.
 */
function clubEnds(model: PreviewModel, club: number, spin: Spin): ClubEnds {
  let known = endsOf.get(model)
  if (known?.spin !== spin) {
    const frames = [spinFrame(spin, 0), spinFrame(spin, 1)]
    const clubs = model.sim.ballSegs.map((segs) => {
      const ends = heldEnds(segs, (f, catcher) => {
        const { axis, dir } = frames[f.hand ?? 0]
        return landsReversed(spinTurns(spin, f.height), axis, dir, frames[catcher].dir)
      })
      return { ends, swaps: swapsInLoop(ends, model.sim.loop) }
    })
    known = { spin, clubs }
    endsOf.set(model, known)
  }
  return known.clubs[club]
}

/**
 * Writes the way each club's body points at `seconds` into `out` (three
 * numbers a ball: right, forward, up), thrown with `spin` or the animator's
 * default (a 3 a single, a 5 a double). Held, it points the way it is thrown
 * next, turned over where it was caught pointing the other way.
 */
export function sampleClubs(
  model: PreviewModel,
  seconds: number,
  out: Float64Array,
  spin: Spin | null = null,
) {
  const s: Spin = spin ?? PROP_SPINS.club.normal
  const frames = [spinFrame(s, 0), spinFrame(s, 1)]
  const { loop, ballSegs } = model.sim
  const tB = loopBeat(model, seconds)
  const lap = Math.floor((seconds * model.tempo) / loop.len)
  const halfs = typeof s.turns === 'number' && isHalfTurned(s.turns)
  ballSegs.forEach((segs, i) => {
    const held = halfs ? clubEnds(model, i, s) : null
    const swapped = held !== null && lap % 2 !== 0 && held.swaps
    const pointing = (f: FlightSeg, u: number) => {
      const { axis, dir } = frames[f.hand ?? 0]
      const reversed = ((held?.ends.get(f)?.[0] ?? 0) === 1) !== swapped
      return axis
        ? turnVec(dir, axis, Math.PI * ((reversed ? 1 : 0) + 2 * spinTurns(s, f.height) * u))
        : dir
    }
    const seg = segmentAt(segs, tB)
    const u = seg ? segmentU(seg, tB) : 0
    const { axis, dir } = frames[seg?.hand ?? 0]
    let to = dir
    if (seg?.kind === 'flight') to = pointing(seg, u)
    else if (seg) {
      if (seg.flightOut) to = pointing(seg.flightOut, 0)
      const from = seg.flightIn ? pointing(seg.flightIn, 1) : to
      const over = turnOver(from, to, axis)
      if (over !== null) to = turnVec(from, axis!, over * u * u * (3 - 2 * u))
    }
    out.set(to, 3 * i)
  })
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

export async function fetchPreview(
  pattern: string,
  motion: PreviewMotion = DEFAULT_MOTION,
  figure = false,
): Promise<PreviewModel | null> {
  const info = await fetchSiteswapInfo(pattern)
  if (!isAnimatable(info)) return null
  const ladder = await fetchLadder(pattern, 'full')
  return inTurn(() => buildPreview(simInputFromLadder(ladder), motion, figure))
}

export const previewQueries = {
  all: () => ['pattern-preview'] as const,
  /**
   * A pattern's card preview, or null when it has none, moving as `motion`
   * says (a trick's own animation) or with the animator's defaults. Built
   * once: the sim does not go stale, and it is compared by reference rather
   * than walked. Beside a stick figure (`figure`), at the juggler's scale.
   */
  model: (pattern: string, motion: PreviewMotion = DEFAULT_MOTION, figure = false) =>
    queryOptions({
      queryKey: [...previewQueries.all(), pattern, motionKey(motion), figure ? 'figure' : 'cards'],
      queryFn: () => fetchPreview(pattern, motion, figure),
      staleTime: Infinity,
      structuralSharing: false,
    }),
  /**
   * The preview of throw heights given directly, for a page that knows its
   * pattern ahead of time: no parsing, so no wasm module either.
   */
  heights: (heights: number[], figure = false) =>
    queryOptions({
      queryKey: [
        ...previewQueries.all(),
        'heights',
        heights.join(','),
        figure ? 'figure' : 'cards',
      ],
      queryFn: () => inTurn(() => buildPreview(vanillaInput(heights), DEFAULT_MOTION, figure)),
      staleTime: Infinity,
      structuralSharing: false,
    }),
  /**
   * A still of the pattern as a PNG file for a share to attach, or null
   * when the animator cannot draw it. Built from the page's own preview,
   * and ahead of the click: a share sheet opens only straight from a tap.
   */
  image: (pattern: string, label?: string, sublabel?: string) =>
    queryOptions({
      queryKey: [...previewQueries.all(), pattern, 'image', label ?? '', sublabel ?? ''],
      queryFn: async ({ client }) => {
        const model = await client.ensureQueryData(previewQueries.model(pattern))
        if (!model) return null
        // Its own chunk: only a page that shares needs the image.
        const { patternImageFile } = await import('./patternImage')
        return patternImageFile(model, { label, sublabel }, pattern)
      },
      staleTime: Infinity,
      structuralSharing: false,
    }),
}
