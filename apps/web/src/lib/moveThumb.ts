import {
  projectPoint,
  sampleTrack,
  segmentAt,
  type PathView,
  type Sim,
  type Vec3,
} from '@gojuggle/animator-core'

// A move's picture in the move picker (MoveGrid): the hands' and the props'
// paths with the move, flattened to one view, and what the move changes
// against the same animation without it. The changed stretches are drawn
// strong and the rest faint, with arrows along the changed hand paths for
// the way the hands go round, so a move that only changes the 9s of 97531
// does not look like the cascade it is in, and Reverse shows its turn.

/** How far (cm) a hand or prop is from where it is without the move for it to count as moved. */
export const MOVED_CM = 2
const HAND_SAMPLES = 240
const PROP_SAMPLES_PER_BEAT = 24
const MARGIN_CM = 6
/** At most this many arrows on a hand's path. */
const ARROWS_PER_HAND = 2
/** A run shorter than this share of the view's width gets no arrow. */
const ARROW_MIN_RUN = 0.15
/** An arrow's length, as a share of the view's width. */
const ARROW_SIZE = 0.11

type Pt = [number, number]

export interface ThumbRun {
  /** Whether the hand holds a prop along it (hands only). */
  holding: boolean
  /** Whether the move changes it. */
  moved: boolean
  pts: Pt[]
}

export interface MoveThumb {
  /** The view's extent in cm, x right and y up, at the aspect asked for. */
  box: { x0: number; y0: number; x1: number; y1: number }
  hands: { runs: ThumbRun[]; arrows: [Pt, Pt, Pt][] }[]
  props: ThumbRun[][]
  /** Whether the move changes any path: a move that changes none (a pose, an elbow) has no picture. */
  moved: boolean
}

const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/** Runs of a track: split where the hand takes or lets go of a prop, or where the move starts or stops changing it. */
function runsOf(pts: Pt[], holding: boolean[], moved: boolean[]): ThumbRun[] {
  const runs: ThumbRun[] = []
  pts.forEach((q, i) => {
    const last = runs[runs.length - 1]
    if (!last || last.holding !== holding[i] || last.moved !== moved[i])
      // runs join: each starts where the one before ended
      runs.push({
        holding: holding[i],
        moved: moved[i],
        pts: last ? [last.pts[last.pts.length - 1], q] : [q],
      })
    else last.pts.push(q)
  })
  return runs
}

const runLength = (pts: Pt[]) =>
  pts.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]), 0)

/** An arrowhead halfway along a run, pointing the way it goes: its tip and the two corners of its base. */
function arrowOn(pts: Pt[], size: number): [Pt, Pt, Pt] | null {
  const half = runLength(pts) / 2
  let walked = 0
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]]
    const step = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (walked + step < half || step === 0) {
      walked += step
      continue
    }
    const u = (half - walked) / step
    const mid: Pt = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]
    // the direction over a few samples either side, steadier than one step
    const [p, q] = [pts[Math.max(0, i - 3)], pts[Math.min(pts.length - 1, i + 2)]]
    const len = Math.hypot(q[0] - p[0], q[1] - p[1])
    if (len === 0) return null
    const d: Pt = [(q[0] - p[0]) / len, (q[1] - p[1]) / len]
    const n: Pt = [-d[1], d[0]]
    const tip: Pt = [mid[0] + d[0] * size * 0.6, mid[1] + d[1] * size * 0.6]
    const back: Pt = [mid[0] - d[0] * size * 0.4, mid[1] - d[1] * size * 0.4]
    return [
      tip,
      [back[0] + n[0] * size * 0.45, back[1] + n[1] * size * 0.45],
      [back[0] - n[0] * size * 0.45, back[1] - n[1] * size * 0.45],
    ]
  }
  return null
}

/**
 * The picture of `sim` (the animation with a move) against `base` (without
 * it; null to draw all of it as moved), in `view`, at `aspect` (width over
 * height). The view fits the hands' paths; the room the aspect adds goes
 * above them in a view from the front or side, where the props fly, and
 * the props' paths run out of it.
 */
export function moveThumb(
  sim: Sim,
  base: Sim | null,
  { beatDur, view, aspect }: { beatDur: number; view: PathView; aspect: number },
): MoveThumb {
  // the same moments of both, from where both are past their warm-up
  const start = Math.max(sim.loop.start, base?.loop.start ?? -Infinity)
  const handTimes = Array.from(
    { length: HAND_SAMPLES + 1 },
    (_, i) => start + (i * sim.pathLen) / HAND_SAMPLES,
  )
  const propSamples = Math.ceil(PROP_SAMPLES_PER_BEAT * sim.loop.len)
  const propTimes = Array.from(
    { length: propSamples + 1 },
    (_, i) => start + (i * sim.loop.len) / propSamples,
  )
  const track = (
    segs: Sim['ballSegs'][number],
    baseSegs: typeof segs | undefined,
    times: number[],
  ) =>
    times.map((t) => {
      const p = sampleTrack(segs, t, beatDur)
      const moved = !baseSegs || dist(p, sampleTrack(baseSegs, t, beatDur)) > MOVED_CM
      return { p, q: projectPoint(p, view), moved }
    })

  const handTracks = sim.handSegs.map((segs, h) =>
    track(segs, base?.handSegs[h], handTimes).map((s, i) => {
      const seg = segmentAt(segs, handTimes[i])
      return { ...s, holding: seg?.kind === 'carry' && (seg.props?.length ?? 0) > 0 }
    }),
  )
  // props by their place in the sim: both sims are of the same pattern
  const propTracks = sim.ballSegs.map((segs, b) => track(segs, base?.ballSegs[b], propTimes))

  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const s of handTracks.flat()) {
    ;[x0, y0, x1, y1] = [
      Math.min(x0, s.q[0]),
      Math.min(y0, s.q[1]),
      Math.max(x1, s.q[0]),
      Math.max(y1, s.q[1]),
    ]
  }
  ;[x0, y0, x1, y1] = [x0 - MARGIN_CM, y0 - MARGIN_CM, x1 + MARGIN_CM, y1 + MARGIN_CM]
  const [w, h] = [x1 - x0, y1 - y0]
  if (w / h > aspect) {
    const more = w / aspect - h
    if (view === 'top') [y0, y1] = [y0 - more / 2, y1 + more / 2]
    else y1 += more
  } else {
    const more = h * aspect - w
    ;[x0, x1] = [x0 - more / 2, x1 + more / 2]
  }

  const width = x1 - x0
  const hands = handTracks.map((samples) => {
    const runs = runsOf(
      samples.map((s) => s.q),
      samples.map((s) => s.holding),
      samples.map((s) => s.moved),
    )
    const arrows = runs
      .filter((r) => r.moved && runLength(r.pts) >= ARROW_MIN_RUN * width)
      .sort((a, b) => runLength(b.pts) - runLength(a.pts))
      .slice(0, ARROWS_PER_HAND)
      .map((r) => arrowOn(r.pts, ARROW_SIZE * width))
      .filter((a) => a !== null)
    return { runs, arrows }
  })
  const props = propTracks.map((samples) =>
    runsOf(
      samples.map((s) => s.q),
      samples.map(() => false),
      samples.map((s) => s.moved),
    ),
  )
  const moved = [...handTracks, ...propTracks].some((t) => t.some((s) => s.moved))
  return { box: { x0, y0, x1, y1 }, hands, props, moved }
}
