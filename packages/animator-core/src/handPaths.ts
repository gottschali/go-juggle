import { sampleTrack, segmentAt } from './curve'
import type { Sim, Vec3 } from './types'

// The hands' paths over one period of their movement, flattened to a view:
// what the review page plots beside the animation and what a debugging
// run writes to SVG (apps/web/src/lib/handPaths.debug.test.ts). A path
// read at a glance shows what the 3D view hides in motion: a hand standing
// still, a corner, a jump, a dwell that does not dip.

/** Slower than this (cm/s) a hand counts as standing still. */
export const STILL_CM_S = 15

export interface HandPathSample {
  /** The sim beat. */
  t: number
  p: Vec3
  /** cm/s, from the sample before. */
  speed: number
  /** Whether the hand holds a prop. */
  holding: boolean
}

export interface HandPaths {
  /** Where the samples start (sim beats) and how long they run: one period of the hands' paths. */
  start: number
  len: number
  hands: [HandPathSample[], HandPathSample[]]
}

/** Samples each hand over one period of its path (sim.pathLen) from the loop's start. */
export function handPaths(sim: Sim, beatDur: number, samples = 240): HandPaths {
  const start = sim.loop.start
  const len = sim.pathLen
  const dt = len / samples
  const hands = [0, 1].map((h) => {
    const segs = sim.handSegs[h]
    const out: HandPathSample[] = []
    let prev = sampleTrack(segs, start - dt, beatDur)
    for (let i = 0; i <= samples; i++) {
      const t = start + i * dt
      const p = sampleTrack(segs, t, beatDur)
      const seg = segmentAt(segs, t)
      const d = Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2])
      out.push({
        t,
        p,
        speed: d / (dt * beatDur),
        holding: seg?.kind === 'carry' && (seg.props?.length ?? 0) > 0,
      })
      prev = p
    }
    return out
  }) as [HandPathSample[], HandPathSample[]]
  return { start, len, hands }
}

/**
 * Which way the paths are looked at: from the front as the animator's front
 * camera sees it (the juggler's right on the left), from above with the
 * front at the bottom, or from the juggler's right side.
 */
export type PathView = 'front' | 'top' | 'side'

export const PATH_VIEWS: readonly PathView[] = ['front', 'top', 'side']

/** A point in a view: x to the right, y up, cm. */
export function projectPoint(p: Vec3, view: PathView): [number, number] {
  if (view === 'front') return [-p[0], p[2]]
  if (view === 'top') return [-p[0], -p[1]]
  return [p[1], p[2]]
}

/** The paths as a view draws them: polylines split where the hand takes or lets go of a prop, and where it stands still. */
export interface PathDrawing {
  /** The view's extent, cm, with a margin. */
  box: { x0: number; y0: number; x1: number; y1: number }
  hands: {
    runs: { holding: boolean; pts: [number, number][] }[]
    still: [number, number][]
  }[]
}

export function drawPaths(paths: HandPaths, view: PathView, marginCm = 6): PathDrawing {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
  const hands = paths.hands.map((samples) => {
    const runs: PathDrawing['hands'][number]['runs'] = []
    const still: [number, number][] = []
    for (const s of samples) {
      const q = projectPoint(s.p, view)
      ;[x0, y0, x1, y1] = [
        Math.min(x0, q[0]),
        Math.min(y0, q[1]),
        Math.max(x1, q[0]),
        Math.max(y1, q[1]),
      ]
      const last = runs[runs.length - 1]
      if (!last || last.holding !== s.holding) {
        // runs join: each starts where the one before ended
        runs.push({ holding: s.holding, pts: last ? [last.pts[last.pts.length - 1], q] : [q] })
      } else last.pts.push(q)
      if (s.speed < STILL_CM_S) still.push(q)
    }
    return { runs, still }
  })
  return {
    box: { x0: x0 - marginCm, y0: y0 - marginCm, x1: x1 + marginCm, y1: y1 + marginCm },
    hands,
  }
}

/** The colours handPathSvg draws with. */
export interface PathColors {
  hands: [string, string]
  still: string
  text: string
  frame: string
}

const DEFAULT_COLORS: PathColors = {
  hands: ['#1c7ed6', '#e8590c'],
  still: '#e03131',
  text: '#495057',
  frame: '#dee2e6',
}

/**
 * The paths as a standalone SVG document, for a debugging run to write to a
 * file: the right hand and the left in their colours, solid while holding a
 * prop and dashed empty, a dot wherever a hand stands still, and a line
 * saying how much of the period each hand does.
 */
export function handPathSvg(
  paths: HandPaths,
  {
    view = 'front',
    title = '',
    width = 360,
    height = 300,
    colors = DEFAULT_COLORS,
  }: { view?: PathView; title?: string; width?: number; height?: number; colors?: PathColors } = {},
): string {
  const d = drawPaths(paths, view)
  const top = title ? 24 : 6
  const bottom = 34
  const { x0, y0, x1, y1 } = d.box
  const s = Math.min((width - 12) / (x1 - x0), (height - top - bottom) / (y1 - y0))
  const X = (x: number) => (6 + (x - x0) * s).toFixed(1)
  const Y = (y: number) => (top + (y1 - y) * s).toFixed(1)
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" font-family="sans-serif" font-size="12">`,
    `<rect width="100%" height="100%" fill="#fff" stroke="${colors.frame}"/>`,
  ]
  if (title)
    parts.push(`<text x="6" y="16" font-weight="bold" fill="${colors.text}">${esc(title)}</text>`)
  d.hands.forEach((hand, h) => {
    for (const run of hand.runs) {
      const pts = run.pts.map(([x, y]) => `${X(x)},${Y(y)}`).join(' ')
      const dash = run.holding ? '' : ' stroke-dasharray="4 3"'
      parts.push(
        `<polyline points="${pts}" fill="none" stroke="${colors.hands[h]}" stroke-width="2"${dash}/>`,
      )
    }
    for (const [x, y] of hand.still)
      parts.push(`<circle cx="${X(x)}" cy="${Y(y)}" r="2.5" fill="${colors.still}" opacity="0.6"/>`)
  })
  const share = (h: number) =>
    Math.round((100 * d.hands[h].still.length) / Math.max(1, paths.hands[h].length))
  parts.push(
    `<text x="6" y="${height - 20}" fill="${colors.text}">${view}, ${paths.len} beats; solid holding, dashed empty</text>`,
    `<text x="6" y="${height - 6}" fill="${colors.text}">still (&lt;${STILL_CM_S} cm/s): right ${share(0)}%, left ${share(1)}%</text>`,
    '</svg>',
  )
  return parts.join('\n')
}
