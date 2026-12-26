import {
  advanceStart,
  BODY,
  heldEnds,
  isHalfTurned,
  landsReversed,
  PROP_SPINS,
  sampleStart,
  sampleTrack,
  segmentAt,
  segmentU,
  spinFrame,
  spinTurns,
  startClock,
  swapsInLoop,
  turnOver,
  turnVec,
  type FlightSeg,
  type Spin,
  type StartClock,
} from '@gojuggle/animator-core'
import { queryOptions } from '@tanstack/react-query'
import { fetchLadder, fetchSiteswapInfo } from '../api/siteswap'
import type { SiteswapInfo } from '../api/types'
import { ANIMATOR_DEFAULTS, motionSettingsOf } from './animatorSettings'
import type { BuildReply, BuildRequest, PreviewSource } from './buildPreview'
import type { PreviewModel, PreviewMotion } from './previewModel'
import { plainSiteswap } from './siteswapExplorer'

// The card preview's take on the pattern animator: animator-core's sim,
// sampled into a flat 2D view (left-right and height) instead of a three.js
// scene, so a page of cards can each show one. The animator's default
// choreography, dwell and tempo (ANIMATOR_DEFAULTS), so a preview moves like
// the pattern does there.

/** A motion as a query key: the one preview per pattern and motion. */
const motionKey = (motion: PreviewMotion) =>
  `${JSON.stringify(motionSettingsOf(motion))}/${Math.round(motion.dwellPct)}/${Math.round(motion.tempo * 10) / 10}`

// The time a still of the pattern stands at (a reduced-motion preview, a
// shared image): a moment into the loop, when the balls are spread over
// their arcs.
export const STILL_SECONDS = 0.3

/**
 * Whether the animator can draw a pattern: one solo juggler, whatever the
 * notation (vanilla, sync or multiplex). Passing is not animated yet (see
 * animator-react's parsePatternForAnimator).
 */
export const isAnimatable = (info: SiteswapInfo): boolean => info.valid && info.beats?.length === 1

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

/** Where a start is `seconds` after it began, playing at `speed` times the pattern's tempo. */
export function startAt(model: PreviewModel, seconds: number, speed: number): StartClock {
  const clock = startClock(model.sim)
  advanceStart(clock, seconds, speed * model.tempo)
  return clock
}

/** A start's beat, wrapped around the seamless loop once the opening has run into it. */
const startBeat = ({ sim: { loop } }: PreviewModel, { beat }: StartClock) =>
  beat < loop.start ? beat : loop.start + ((beat - loop.start) % loop.len)

/** The sim's beat at `seconds`, wrapped around its seamless loop. */
const loopBeat = ({ sim: { loop }, tempo }: PreviewModel, seconds: number) =>
  loop.start + ((((seconds * tempo) % loop.len) + loop.len) % loop.len)

/**
 * Writes the balls' and then the two hands' (x, y) view positions at
 * `seconds` into `out`, which holds 2 * (balls + 2) numbers. The time wraps
 * around the sim's seamless loop; with a `start` it is where that is instead.
 */
export function sampleFrame(
  model: PreviewModel,
  seconds: number,
  out: Float64Array,
  start?: StartClock,
) {
  const { ballSegs, handSegs } = model.sim
  const { tempo, rest } = model
  const beatDur = 1 / tempo
  const tB = start ? startBeat(model, start) : loopBeat(model, seconds)
  let i = 0
  for (const [ball, segs] of ballSegs.entries()) {
    const p = start
      ? sampleStart(model.sim, ball, model.waiting[ball], tB, beatDur, [
          model.ballR / model.spread,
          model.ballR,
        ])
      : sampleTrack(segs, tB, beatDur)
    out[i++] = model.spread * p[0]
    out[i++] = -p[2]
  }
  for (const [hand, segs] of handSegs.entries()) {
    // A hand that never throws (one of 4000's) waits at its catch point.
    const p = segs.length > 0 ? sampleTrack(segs, tB, beatDur) : rest[hand]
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
  start?: StartClock,
  spin: Spin | null = null,
) {
  const s: Spin = spin ?? PROP_SPINS.club.normal
  const frames = [spinFrame(s, 0), spinFrame(s, 1)]
  const { loop, ballSegs } = model.sim
  const tB = start ? startBeat(model, start) : loopBeat(model, seconds)
  // a start's opening leads into the first lap
  const beats = start ? Math.max(0, start.beat - loop.start) : seconds * model.tempo
  const lap = Math.floor(beats / loop.len)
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

let worker: Worker | undefined
let nextId = 0
const pending = new Map<
  number,
  { resolve: (model: PreviewModel | null) => void; reject: (err: Error) => void }
>()

/** The worker that builds previews, started with the first one. */
function builder(): Worker {
  if (worker) return worker
  worker = new Worker(new URL('./buildPreview.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = ({ data }: MessageEvent<BuildReply>) => {
    const call = pending.get(data.id)
    pending.delete(data.id)
    if ('error' in data) call?.reject(new Error(data.error))
    else call?.resolve(data.model)
  }
  // Its code did not arrive: the next preview tries again.
  worker.onerror = () => {
    worker?.terminate()
    worker = undefined
    for (const call of pending.values()) call.reject(new Error('the preview worker failed'))
    pending.clear()
  }
  return worker
}

const build = (source: PreviewSource, motion: PreviewMotion, figure: boolean) =>
  new Promise<PreviewModel | null>((resolve, reject) => {
    const id = nextId++
    const target = builder()
    pending.set(id, { resolve, reject })
    target.postMessage({ id, source, motion, figure } satisfies BuildRequest)
  })

export async function fetchPreview(
  pattern: string,
  motion: PreviewMotion = ANIMATOR_DEFAULTS,
  figure = false,
  entry = false,
): Promise<PreviewModel | null> {
  // A plain pattern needs no parsing, so no wasm module either, but for its entry.
  const heights = entry ? null : plainSiteswap(pattern)
  if (heights) return build({ heights }, motion, figure)
  const info = await fetchSiteswapInfo(pattern)
  if (!isAnimatable(info)) return null
  const ladder = await fetchLadder(pattern, 'full')
  return build({ ladder, entry }, motion, figure)
}

export const previewQueries = {
  all: () => ['pattern-preview'] as const,
  /**
   * A pattern's card preview, or null when it has none, moving as `motion`
   * says (a trick's own animation) or with the animator's defaults. Built
   * once: the sim does not go stale, and it is compared by reference rather
   * than walked. Beside a stick figure (`figure`), at the juggler's scale;
   * with `entry`, a start of it begins with the throws into the pattern.
   */
  model: (
    pattern: string,
    motion: PreviewMotion = ANIMATOR_DEFAULTS,
    figure = false,
    entry = false,
  ) =>
    queryOptions({
      queryKey: [
        ...previewQueries.all(),
        pattern,
        motionKey(motion),
        figure ? 'figure' : 'cards',
        entry ? 'entry' : 'loop',
      ],
      queryFn: () => fetchPreview(pattern, motion, figure, entry),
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
      queryFn: () => build({ heights }, ANIMATOR_DEFAULTS, figure),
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
