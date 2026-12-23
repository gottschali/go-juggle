// Where the parts of a causal diagram go: pure geometry over a Ladder, as
// ladderLayout is for the ladder, so CausalDiagram only draws.
//
// A causal diagram has a row per juggler, a node per throw, and an arrow
// from each throw to the throw it causes: the one the catching hand makes
// last before the prop lands, to have a hand free for it. In an async
// pattern a throw of height h on beat b causes the throw on beat b + h - 2,
// so a 3 points to the next beat, a 2 (a hold) to itself and a 1 (a zip)
// back to the beat before. An arrow between rows is a pass.

import type { Ladder, LadderThrow } from '../api/types'
import { edgePath } from '../graph/renderers/edgePath'
import { arrowHead, handsOn, type Point } from './ladderLayout'

export const CAUSAL_BEAT_WIDTH = 44
/** Room on the left for the jugglers' names. */
const LEFT = 30
const RIGHT = 22
const TOP = 14
/** Space between two jugglers' rows, for the passes. */
const PASS_GAP = 90
/** How far apart a sync juggler's hands are, the right above the left. */
const SYNC_OFFSET = 22
const NODE_RADIUS = 11
const SYNC_NODE_RADIUS = 10
/** Room for the hand's letter beside a node. */
const LETTER_ROOM = 12
/** The highest an arc over or under a row rises. */
const MAX_RISE = 64

export interface CausalNode {
  key: string
  beat: number
  hand: number
  juggler: number
  /** A beat outside those drawn, shown only as where an arrow points. */
  ghost: boolean
  at: Point
  /** Every throw the hand makes here: several in a multiplex, none for an empty hand. A ghost's are those of the same beat of the period. */
  throws: LadderThrow[]
  /** Where the hand's letter goes. */
  letterAt: Point
}

export type ArrowKind = 'forward' | 'back' | 'hold' | 'pass'

export interface CausalArrow {
  throw: LadderThrow
  index: number
  kind: ArrowKind
  /** The beat and hand of the throw it causes. */
  target: { beat: number; hand: number }
  path: string
  /** The triangle at its tip, as an SVG points list. */
  head: string
  /** Made before beat 0, so it comes in from the left edge. */
  incoming?: boolean
}

export interface CausalLayout {
  width: number
  height: number
  /** The y of each juggler's row. */
  rowY: number[]
  numbersY: number
  nodeRadius: number
  nodes: CausalNode[]
  arrows: CausalArrow[]
  /** The x of a beat. */
  xOf: (beat: number) => number
}

const jugglerOf = (hand: number) => Math.floor(hand / 2)

/** Whether the hands keep the async or sync rhythm, every other beat; a polyrhythm's keep their own. */
const evenRhythm = (model: Ladder) => model.unit === undefined && model.step <= 2

/**
 * The last beat before `landing` that `hand` throws on: what it throws then
 * is what makes room for the prop landing in it. Async hands take turns, so
 * a hand throws on every other beat, as do sync hands, which throw together
 * on the even beats. A polyrhythm's hands keep a rhythm of their own, read
 * off the throws they make.
 */
export function causedBeat(model: Ladder, hand: number, landing: number): number | null {
  if (evenRhythm(model)) {
    for (let beat = landing - 1; beat >= landing - 2; beat--)
      if (handsOn(model, beat).includes(hand)) return beat
    return null
  }
  const span = Math.max(1, model.span)
  const mod = (beat: number) => ((beat % span) + span) % span
  const sites = new Set(
    [...model.incoming, ...model.throws].filter((t) => t.hand === hand).map((t) => mod(t.beat)),
  )
  for (let beat = landing - 1; beat >= landing - span; beat--) if (sites.has(mod(beat))) return beat
  return null
}

interface Options {
  /** Draw the pattern going on forever: arrows from before the first beat come in on the left, those to after the last run on. */
  endless?: boolean
}

const head = (tip: Point, dir: Point) => arrowHead(tip, dir, 9, 4.5)

/**
 * An arrow from one node to another, its middle bowed `bow` off the straight
 * line (edgePath's offset; straight for 0), stopping at the rim of the node
 * it points to. It starts under the node it leaves, which is drawn over it.
 */
function arrowTo(from: Point, to: Point, bow: number, r: number) {
  const p = edgePath(from.x, from.y, to.x, to.y, bow, false, r + 1)
  return { path: p.d, head: head(p.tip!, p.dir!) }
}

/** A loop out of a node and back into it, for a hold, on the side `sign` says (-1 above). */
function loop(at: Point, r: number, sign: number) {
  const angle = (deg: number) => (deg * Math.PI) / 180
  const start = { x: at.x - r * Math.sin(angle(35)), y: at.y + sign * r * Math.cos(angle(35)) }
  const end = { x: at.x + r * Math.sin(angle(35)), y: at.y + sign * r * Math.cos(angle(35)) }
  const c1 = { x: at.x - 20, y: at.y + sign * (r + 26) }
  const c2 = { x: at.x + 20, y: at.y + sign * (r + 26) }
  const tip = { x: end.x + 0.6, y: end.y + sign * 1 }
  // a cubic ends heading from its last control point
  const length = Math.hypot(tip.x - c2.x, tip.y - c2.y)
  return {
    path: `M ${start.x} ${start.y} C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${tip.x} ${tip.y}`,
    head: head(tip, { x: (tip.x - c2.x) / length, y: (tip.y - c2.y) / length }),
    rise: r + 20,
  }
}

/** How high an arc spanning this many beats rises from its row. */
const riseOf = (beats: number) => Math.min(MAX_RISE, 10 + beats * 9)

export function layoutCausal(model: Ladder, { endless = false }: Options = {}): CausalLayout {
  const jugglers = Math.max(1, model.jugglers)
  // a sync juggler's hands (and a polyrhythm's) can throw on the same beat,
  // so they are drawn apart, the right above the left
  const sync = model.step !== 1
  const r = sync ? SYNC_NODE_RADIUS : NODE_RADIUS
  const drawn = endless ? [...model.incoming, ...model.throws] : model.throws
  const inWindow = (beat: number) => beat >= 0 && beat < model.beats

  const caused = drawn.map((t) => {
    const beat = causedBeat(model, t.to, t.beat + t.height)
    return beat === null ? null : { beat, hand: t.to }
  })
  const targets = caused.filter((c) => c !== null)
  const firstBeat = endless ? 0 : Math.min(0, ...targets.map((c) => c.beat))
  const lastBeat = endless
    ? model.beats - 1
    : Math.max(model.beats - 1, ...targets.map((c) => c.beat))
  const xOf = (beat: number) => LEFT + (beat - firstBeat) * CAUSAL_BEAT_WIDTH

  // how a throw's arrow runs, before the rows have a place
  type Shape = { kind: ArrowKind; sign: number; rise: number }
  const shapes: (Shape | null)[] = drawn.map((t, i) => {
    const c = caused[i]
    if (!c) return null
    const row = jugglerOf(t.hand)
    if (jugglerOf(c.hand) !== row) return { kind: 'pass', sign: 0, rise: 0 }
    // a sync juggler's left hand sits below the right, so its arcs go under
    const outer = sync && t.hand % 2 === 1 ? 1 : -1
    if (c.beat === t.beat && c.hand === t.hand) return { kind: 'hold', sign: outer, rise: r + 20 }
    const span = Math.abs(c.beat - t.beat)
    if (c.beat >= t.beat) {
      // an arrow needs no arc when nothing lies in its way: on one row, only
      // to the next beat; with the hands apart, when the hand it points to
      // throws nothing in between (a sync 2x points to the other hand on the
      // same beat)
      const before = causedBeat(model, c.hand, c.beat)
      const straight = sync ? before === null || before <= t.beat : span <= 1
      return { kind: 'forward', sign: outer, rise: straight ? 0 : riseOf(span) }
    }
    return { kind: 'back', sign: -outer, rise: riseOf(span) }
  })

  const above = new Array<number>(jugglers).fill(0)
  const below = new Array<number>(jugglers).fill(0)
  drawn.forEach((t, i) => {
    const s = shapes[i]
    if (!s || s.kind === 'pass') return
    const row = jugglerOf(t.hand)
    if (s.sign < 0) above[row] = Math.max(above[row], s.rise)
    else below[row] = Math.max(below[row], s.rise)
  })
  const half = (sync ? SYNC_OFFSET : 0) + r + LETTER_ROOM
  const rowY: number[] = []
  let y = TOP + Math.max(above[0], half)
  for (let row = 0; row < jugglers; row++) {
    if (row > 0) y += Math.max(below[row - 1], half) + PASS_GAP + Math.max(above[row], half)
    rowY.push(y)
  }
  const numbersY = rowY[jugglers - 1] + Math.max(below[jugglers - 1], half) + 16

  const yOf = (hand: number) => {
    const base = rowY[jugglerOf(hand)]
    return sync ? base + (hand % 2 === 0 ? -SYNC_OFFSET : SYNC_OFFSET) : base
  }
  const at = (beat: number, hand: number): Point => ({ x: xOf(beat), y: yOf(hand) })

  const nodes = new Map<string, CausalNode>()
  const addNode = (beat: number, hand: number, t?: LadderThrow) => {
    if (endless && !inWindow(beat)) return
    const key = `${beat}:${hand}`
    const node = nodes.get(key) ?? {
      key,
      beat,
      hand,
      juggler: jugglerOf(hand),
      ghost: !inWindow(beat),
      at: at(beat, hand),
      throws: [],
      letterAt: {
        x: xOf(beat),
        y: sync && hand % 2 === 0 ? yOf(hand) - r - 4 : yOf(hand) + r + 10,
      },
    }
    if (t) node.throws.push(t)
    nodes.set(key, node)
  }
  // every beat a hand could throw on, so an empty hand shows too, and the
  // beats out to the farthest an arrow points
  for (let beat = firstBeat; beat <= lastBeat; beat++) {
    if (evenRhythm(model)) for (const hand of handsOn(model, beat)) addNode(beat, hand)
  }
  for (const t of model.throws) addNode(t.beat, t.hand, t)
  for (const c of targets) addNode(c.beat, c.hand)
  // the pattern repeats, so a ghost throws what the same juggler's hand
  // throws a whole number of periods away
  const period = Math.max(1, model.period)
  for (const node of nodes.values()) {
    if (!node.ghost || !evenRhythm(model)) continue
    const same = (t: LadderThrow) =>
      jugglerOf(t.hand) === node.juggler &&
      (!sync || t.hand === node.hand) &&
      (((t.beat - node.beat) % period) + period) % period === 0
    const first = model.throws.find(same)
    if (first) node.throws = model.throws.filter((t) => same(t) && t.beat === first.beat)
  }

  const arrows: CausalArrow[] = []
  drawn.forEach((t, index) => {
    const c = caused[index]
    const s = shapes[index]
    if (!c || !s) return
    const from = at(t.beat, t.hand)
    const to = at(c.beat, c.hand)
    let drawnArrow: { path: string; head: string }
    if (s.kind === 'hold') drawnArrow = loop(from, r, s.sign)
    else if (s.kind === 'pass') {
      // a pass to a row further off bows a little, clear of the rows between
      const rows = Math.abs(jugglerOf(c.hand) - jugglerOf(t.hand))
      drawnArrow = arrowTo(from, to, rows > 1 ? 24 : 0, r)
    } else {
      // an arc peaks at its rise when bowed twice as far, over the row or
      // under it whichever way it runs
      const way = to.x >= from.x ? 1 : -1
      drawnArrow = arrowTo(from, to, s.sign * way * 2 * s.rise, r)
    }
    arrows.push({
      throw: t,
      index,
      kind: s.kind,
      target: c,
      ...drawnArrow,
      ...(t.beat < 0 ? { incoming: true } : {}),
    })
  })

  return {
    width: Math.max(260, xOf(lastBeat) + RIGHT),
    height: numbersY + 14,
    rowY,
    numbersY,
    nodeRadius: r,
    nodes: [...nodes.values()].sort((a, b) => a.beat - b.beat || a.hand - b.hand),
    arrows,
    xOf,
  }
}
