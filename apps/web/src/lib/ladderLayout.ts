// Where the parts of a ladder diagram go: pure geometry over a Ladder, so the
// renderer (SiteswapDiagram) only draws and the placement can be tested.
//
// Hands are numbered by juggler (2j right, 2j+1 left). With one row per
// juggler ("axis") a juggler's hands share a line and every throw is an arc
// over it; with two rows each hand has its own, a throw that stays in its
// hand arcs over (right) or under (left) the row, and one that crosses runs
// between the rows. More jugglers are more rows, nothing else.

import type { Ladder, LadderThrow } from '../api/types'

/** Rows per juggler: 1 is a single axis, 2 a ladder with a row for each hand. */
export type DiagramHands = 1 | 2

export interface LadderSlide {
  hand: 0 | 1
  progress: number
}

export const BEAT_WIDTH = 38
export const MARGIN = 26

/** How far apart the throws of a multiplex are drawn, from or to one hand. */
const SPREAD = 5
const TOP = 12
const LABEL_ROOM = 18
const BOTTOM = 56
/** Space between the rows of one juggler, for the throws that cross. */
const CROSS_GAP = 100
/** Space between rows that have nothing crossing them. */
const ROW_GAP = 36

interface Scale {
  /** Pixels of arc height per beat of throw height. */
  perHeight: number
  max: number
}

const AXIS_SCALE: Scale = { perHeight: 17, max: 188 }
const LADDER_SCALE: Scale = { perHeight: 10, max: 84 }

export interface Point {
  x: number
  y: number
}

export interface PlacedNode {
  key: string
  beat: number
  line: number
  /** The site of the period the beat is, to pick it by. */
  site: number
  /** A beat shown only as the landing of a throw from the last beats. */
  ghost: boolean
  at: Point
  /** The throw made from here, if one is; the first when a multiplex makes several. */
  throw?: LadderThrow
  /** Every throw made from here: several props leave a hand together in a multiplex. */
  throws: LadderThrow[]
  /** How many props are thrown from here or land here, the more of the two: over 1 is a multiplex. */
  props: number
}

export type ThrowShape = 'arc-above' | 'arc-below' | 'cross'

export interface PlacedThrow {
  throw: LadderThrow
  index: number
  shape: ThrowShape
  from: Point
  to: Point
  /** How high the arc rises from its row, or 0 for a crossing. */
  rise: number
  /** The height drawn, which differs from the throw's while it is animated. */
  height: number
  /** Made before beat 0, so it comes in from the left edge. */
  incoming?: boolean
}

export interface DiagramLayout {
  width: number
  height: number
  lines: number
  /** The y of each row. */
  lineY: number[]
  /** The y of the beat numbers. */
  numbersY: number
  nodes: PlacedNode[]
  throws: PlacedThrow[]
  /** Fixed time marks for a slide, including landings beyond the throw window. */
  ruler?: { beat: number; x: number }[]
}

/** The row a hand is on. */
function lineOf(hand: number, hands: DiagramHands): number {
  return hands === 1 ? Math.floor(hand / 2) : hand
}

/** Whether a row's same-hand throws arc over it: the right hand's and an axis's do. */
function arcsAbove(line: number, hands: DiagramHands): boolean {
  return hands === 1 || line % 2 === 0
}

/**
 * The hands that throw on a beat: in a sync pattern every hand on the even
 * beats, else each juggler's hands taking turns, the right on even beats.
 */
export function handsOn(model: Ladder, beat: number): number[] {
  if (model.step === 2) {
    return beat % 2 === 0 ? Array.from({ length: model.jugglers * 2 }, (_, hand) => hand) : []
  }
  const side = ((beat % 2) + 2) % 2
  return Array.from({ length: model.jugglers }, (_, j) => j * 2 + side)
}

/** A triangle with its tip at `tip`, pointing along the unit vector `dir`, as an SVG points list. */
export function arrowHead(tip: Point, dir: Point, back: number, wide: number): string {
  const p1 = { x: tip.x - dir.x * back - dir.y * wide, y: tip.y - dir.y * back + dir.x * wide }
  const p2 = { x: tip.x - dir.x * back + dir.y * wide, y: tip.y - dir.y * back - dir.x * wide }
  return `${tip.x},${tip.y} ${p1.x},${p1.y} ${p2.x},${p2.y}`
}

function xOfBeat(beat: number): number {
  return MARGIN + beat * BEAT_WIDTH
}

interface LayoutOptions {
  /** Shift one hand's throws and catches along the time axis. */
  slide?: LadderSlide
  /** The height to draw a throw at, to animate it; its own by default. */
  heightOf?: (t: LadderThrow) => number
  /**
   * Draw the pattern as going on forever: the throws made before the first
   * beat come in from the left edge, and those landing after the last go on
   * past the right one, with no ghost beats to stop them.
   */
  endless?: boolean
}

/** The chosen hand moves later from sync, and earlier from async. */
export function slideBeatOffset(step: number): number {
  return step === 2 ? 1 : -1
}

/** Flight time after the chosen hand moves a full beat. */
export function slidHeight(t: LadderThrow, hand: 0 | 1, step: number): number {
  return t.height + slideBeatOffset(step) * (Number(t.to === hand) - Number(t.hand === hand))
}

export function layoutLadder(
  model: Ladder,
  hands: DiagramHands,
  { heightOf = (t) => t.height, endless = false, slide }: LayoutOptions = {},
): DiagramLayout {
  const drawn = endless ? [...model.incoming, ...model.throws] : model.throws
  const lines = Math.max(1, model.jugglers) * hands
  const scale = hands === 1 ? AXIS_SCALE : LADDER_SCALE
  const rise = (height: number) => Math.min(scale.max, height * scale.perHeight + 6)

  // room for the arcs over and under each row
  const above = new Array<number>(lines).fill(0)
  const below = new Array<number>(lines).fill(0)
  for (const t of drawn) {
    const line = lineOf(t.hand, hands)
    if (line !== lineOf(t.to, hands)) continue
    const room = rise(heightOf(t)) + LABEL_ROOM
    if (arcsAbove(line, hands)) above[line] = Math.max(above[line], room)
    else below[line] = Math.max(below[line], room)
  }
  const lineY: number[] = []
  let y = TOP + above[0]
  for (let i = 0; i < lines; i++) {
    if (i > 0) {
      const sameJuggler = hands === 2 && i % 2 === 1
      y += below[i - 1] + (sameJuggler ? CROSS_GAP : ROW_GAP) + above[i]
    }
    lineY.push(y)
  }
  const numbersY = lineY[lines - 1] + below[lines - 1] + 20
  const direction = slideBeatOffset(model.step)
  const padding = slide?.hand === 0 && direction === -1 ? 1 : 0
  const point = (beat: number, line: number): Point => ({ x: xOfBeat(beat), y: lineY[line] })

  const placed: PlacedThrow[] = drawn.map((t, index) => {
    const height = heightOf(t)
    const line = lineOf(t.hand, hands)
    const toLine = lineOf(t.to, hands)
    const shape: ThrowShape =
      line !== toLine ? 'cross' : arcsAbove(line, hands) ? 'arc-above' : 'arc-below'
    return {
      throw: t,
      index,
      shape,
      from: point(t.beat, line),
      to: point(t.beat + height, toLine),
      rise: shape === 'cross' ? 0 : rise(height),
      height,
      ...(t.beat < 0 ? { incoming: true } : {}),
    }
  })

  // a node wherever a hand throws or catches: the beats of the ladder for the
  // hands that take part in them, and the landings that run past the end
  const nodes = new Map<string, PlacedNode>()
  const landings = new Map<string, number>()
  const addNode = (beat: number, line: number, t?: LadderThrow, lands = false) => {
    // an endless diagram has no beats past its ends, only throws running on
    if (endless && (beat < 0 || beat >= model.beats)) return
    const key = `${beat}:${line}`
    const node = nodes.get(key) ?? {
      key,
      beat,
      line,
      site: model.period > 0 ? beat % model.period : beat,
      ghost: beat >= model.beats,
      at: point(beat, line),
      throws: [],
      props: 0,
    }
    if (t) {
      node.throws.push(t)
      node.throw ??= t
    }
    if (lands) landings.set(key, (landings.get(key) ?? 0) + 1)
    node.props = Math.max(node.throws.length, landings.get(key) ?? 0)
    nodes.set(key, node)
  }
  for (let beat = 0; beat < model.beats; beat++) {
    for (const hand of handsOn(model, beat)) addNode(beat, lineOf(hand, hands))
  }
  for (const p of placed) {
    addNode(p.throw.beat, lineOf(p.throw.hand, hands), p.throw)
    const landing = Math.round(p.throw.beat + p.height)
    addNode(landing, lineOf(p.throw.to, hands), undefined, true)
  }

  // props that leave or land in one hand together are drawn a little apart, so
  // that a multiplex shows its several throws instead of one
  const spread = (key: (p: PlacedThrow) => string, end: 'from' | 'to') => {
    const groups = new Map<string, PlacedThrow[]>()
    for (const p of placed) groups.set(key(p), [...(groups.get(key(p)) ?? []), p])
    for (const group of groups.values()) {
      if (group.length < 2) continue
      group.sort((a, b) => (a.throw.index ?? 0) - (b.throw.index ?? 0) || b.height - a.height)
      group.forEach((p, i) => {
        p[end] = { ...p[end], x: p[end].x + (i - (group.length - 1) / 2) * SPREAD }
      })
    }
  }
  spread((p) => `${p.throw.beat}:${p.throw.hand}`, 'from')
  spread((p) => `${Math.round(p.throw.beat + p.height)}:${p.throw.to}`, 'to')

  const last = endless
    ? model.beats - 1
    : Math.max(model.beats - 1, ...placed.map((p) => (p.to.x - MARGIN) / BEAT_WIDTH))
  const extraBeat = slide && direction === 1 ? 1 : 0
  let ruler: DiagramLayout['ruler']
  if (slide) {
    const beats = new Set(
      Array.from({ length: model.beats + padding + extraBeat }, (_, i) => i - padding),
    )
    const offset = (line: number) =>
      (padding + (line === slide.hand ? direction * slide.progress : 0)) * BEAT_WIDTH

    for (const node of nodes.values()) {
      node.at.x += offset(node.line)
      if (node.ghost) {
        beats.add(node.beat)
        if (node.line === slide.hand) beats.add(node.beat + direction)
      }
    }
    for (const p of placed) {
      p.from.x += offset(lineOf(p.throw.hand, hands))
      p.to.x += offset(lineOf(p.throw.to, hands))
    }
    ruler = [...beats].sort((a, b) => a - b).map((beat) => ({ beat, x: xOfBeat(beat + padding) }))
  }
  return {
    width: Math.max(300, MARGIN * 2 + (Math.ceil(last) + padding + extraBeat) * BEAT_WIDTH),
    height: numbersY + BOTTOM - 20,
    lines,
    lineY,
    numbersY,
    nodes: [...nodes.values()].sort((a, b) => a.beat - b.beat || a.line - b.line),
    throws: placed,
    ruler,
  }
}

// ---------------------------------------------------------------------------
// The circle: the ladder wrapped around, the last beat followed by the first.
// ---------------------------------------------------------------------------

const CIRCLE_SIZE = 300
const CENTRE: Point = { x: CIRCLE_SIZE / 2, y: CIRCLE_SIZE / 2 }
const OUTER_RADIUS = 112
/** How far in each row after the first sits: the left hand's ring inside the right's. */
const RING_STEP = 42
/** How much an arrow bows towards the centre. */
const BOW = 0.28

export interface CircleNode {
  key: string
  beat: number
  line: number
  site: number
  at: Point
  /** Where its beat number goes, outside the outermost ring. */
  labelAt: Point
  /** The throw made from here, if one is; the first when a multiplex makes several. */
  throw?: LadderThrow
  /** Every throw made from here. */
  throws: LadderThrow[]
  /** How many props are thrown from here or land here, the more of the two. */
  props: number
}

export interface CircleThrow {
  throw: LadderThrow
  index: number
  /** The path of the arrow, a bow towards the centre or a small loop out for a throw landing where it left. */
  path: string
  /** The triangle at its tip, as an SVG points list; none for a loop. */
  head: string | null
  /** Where its height goes: the middle of the arrow. */
  labelAt: Point
  height: number
}

export interface CircleLayout {
  size: number
  centre: Point
  /** The radius of each row's ring. */
  rings: number[]
  nodeRadius: number
  nodes: CircleNode[]
  throws: CircleThrow[]
}

function onRing(beatPosition: number, beats: number, radius: number): Point {
  const angle = (-90 + (beatPosition * 360) / beats) * (Math.PI / 180)
  return { x: CENTRE.x + radius * Math.cos(angle), y: CENTRE.y + radius * Math.sin(angle) }
}

/** A quadratic arc bowed towards the centre, with an arrow head at its end. */
function bowedArrow(a: Point, b: Point) {
  const mx = (a.x + b.x) / 2
  const my = (a.y + b.y) / 2
  const ctrl = { x: mx + (CENTRE.x - mx) * BOW, y: my + (CENTRE.y - my) * BOW }
  const dx = b.x - ctrl.x
  const dy = b.y - ctrl.y
  const len = Math.hypot(dx, dy) || 1
  const ux = dx / len
  const uy = dy / len
  const tip = { x: b.x - ux * 9, y: b.y - uy * 9 }
  return {
    path: `M ${a.x} ${a.y} Q ${ctrl.x} ${ctrl.y} ${b.x} ${b.y}`,
    head: arrowHead(tip, { x: ux, y: uy }, 13, 5.5),
    // the middle of a quadratic arc, at t = 1/2
    mid: { x: 0.25 * a.x + 0.5 * ctrl.x + 0.25 * b.x, y: 0.25 * a.y + 0.5 * ctrl.y + 0.25 * b.y },
  }
}

/** A small loop drawn outwards, for a throw that lands where it left. */
function outwardLoop(at: Point) {
  const ox = at.x - CENTRE.x
  const oy = at.y - CENTRE.y
  const len = Math.hypot(ox, oy) || 1
  const ux = ox / len
  const uy = oy / len
  const c1 = { x: at.x + ux * 30 - uy * 16, y: at.y + uy * 30 + ux * 16 }
  const c2 = { x: at.x + ux * 30 + uy * 16, y: at.y + uy * 30 - ux * 16 }
  return {
    path: `M ${at.x} ${at.y} C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${at.x} ${at.y}`,
    mid: { x: at.x + ux * 26, y: at.y + uy * 26 },
  }
}

/**
 * The ladder wrapped into rings: the beats go once round, a throw landing
 * past the last beat lands on the first again, a row for each hand is a
 * ring (the right hand's outside). A whole number of periods makes it a
 * permutation circle; with two hands the beats that fit them are the span's.
 */
export function layoutCircle(
  model: Ladder,
  hands: DiagramHands,
  { heightOf = (t) => t.height }: LayoutOptions = {},
): CircleLayout {
  const beats = Math.max(1, model.beats)
  const lines = Math.max(1, model.jugglers) * hands
  const rings = Array.from({ length: lines }, (_, line) => OUTER_RADIUS - line * RING_STEP)
  const wrap = (beat: number) => ((beat % beats) + beats) % beats
  const point = (beat: number, line: number) => onRing(wrap(beat), beats, rings[line])

  const nodes = new Map<string, CircleNode>()
  const landings = new Map<string, number>()
  const addNode = (beat: number, line: number, t?: LadderThrow, lands = false) => {
    const b = wrap(Math.round(beat))
    const key = `${b}:${line}`
    const node = nodes.get(key) ?? {
      key,
      beat: b,
      line,
      site: model.period > 0 ? b % model.period : b,
      at: point(b, line),
      labelAt: onRing(b, beats, OUTER_RADIUS + 24),
      throws: [],
      props: 0,
    }
    if (t) {
      node.throws.push(t)
      node.throw ??= t
    }
    if (lands) landings.set(key, (landings.get(key) ?? 0) + 1)
    node.props = Math.max(node.throws.length, landings.get(key) ?? 0)
    nodes.set(key, node)
  }
  for (let beat = 0; beat < beats; beat++) {
    for (const hand of handsOn(model, beat)) addNode(beat, lineOf(hand, hands))
  }

  const placed: CircleThrow[] = model.throws.map((t, index) => {
    const height = heightOf(t)
    const line = lineOf(t.hand, hands)
    const toLine = lineOf(t.to, hands)
    addNode(t.beat, line, t)
    addNode(t.beat + height, toLine, undefined, true)
    const from = point(t.beat, line)
    const to = point(t.beat + height, toLine)
    const loop = Math.hypot(to.x - from.x, to.y - from.y) < 1
    const drawn = loop ? outwardLoop(from) : bowedArrow(from, to)
    return {
      throw: t,
      index,
      path: drawn.path,
      head: loop ? null : (drawn as ReturnType<typeof bowedArrow>).head,
      labelAt: drawn.mid,
      height,
    }
  })

  // room for the nodes: the tightest ring decides how big they can be
  const perRing = new Array<number>(lines).fill(0)
  for (const n of nodes.values()) perRing[n.line]++
  const nodeRadius = Math.max(
    4,
    Math.min(16, ...rings.map((r, line) => (2 * Math.PI * r) / Math.max(1, perRing[line]) / 2.6)),
  )

  return {
    size: CIRCLE_SIZE,
    centre: CENTRE,
    rings,
    nodeRadius,
    nodes: [...nodes.values()].sort((a, b) => a.beat - b.beat || a.line - b.line),
    throws: placed,
  }
}

/** The state before a beat's throws: how many props land on it and on each beat after. */
export interface BeatState {
  /** As it is written: a digit for each beat from this one on, the last landing beat last, so 111 or 11001. */
  text: string
  /** The throws made before the beat that are still in the air at it. */
  inAir: LadderThrow[]
}

/**
 * The state at a beat, read off the ladder's own throws (and those coming in
 * from before it): every prop thrown earlier that lands on this beat or after,
 * by where it lands. A draft that is not a siteswap has one too, with the
 * clash as a 2.
 */
export function stateAt(model: Ladder, beat: number): BeatState {
  const inAir = [...model.incoming, ...model.throws].filter(
    (t) => t.beat < beat && t.beat + t.height >= beat,
  )
  const counts: number[] = []
  for (const t of inAir) {
    const offset = t.beat + t.height - beat
    counts[offset] = (counts[offset] ?? 0) + 1
  }
  const digits = Array.from(counts, (c) => c ?? 0).map((c) => (c > 9 ? '+' : String(c)))
  return { text: digits.join('') || '0', inAir }
}
