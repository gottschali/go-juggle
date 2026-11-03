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

export const BEAT_WIDTH = 38
export const MARGIN = 26

const TOP = 12
const LABEL_ROOM = 18
const BOTTOM = 44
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
  /** The throw made from here, if one is. */
  throw?: LadderThrow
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
}

/** The row a hand is on. */
export function lineOf(hand: number, hands: DiagramHands): number {
  return hands === 1 ? Math.floor(hand / 2) : hand
}

/** Whether a row's same-hand throws arc over it: the right hand's and an axis's do. */
export function arcsAbove(line: number, hands: DiagramHands): boolean {
  return hands === 1 || line % 2 === 0
}

export function xOfBeat(beat: number): number {
  return MARGIN + beat * BEAT_WIDTH
}

interface LayoutOptions {
  /** The height to draw a throw at, to animate it; its own by default. */
  heightOf?: (t: LadderThrow) => number
}

export function layoutLadder(
  model: Ladder,
  hands: DiagramHands,
  { heightOf = (t) => t.height }: LayoutOptions = {},
): DiagramLayout {
  const lines = Math.max(1, model.jugglers) * hands
  const scale = hands === 1 ? AXIS_SCALE : LADDER_SCALE
  const rise = (height: number) => Math.min(scale.max, height * scale.perHeight + 6)

  // room for the arcs over and under each row
  const above = new Array<number>(lines).fill(0)
  const below = new Array<number>(lines).fill(0)
  for (const t of model.throws) {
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
  const point = (beat: number, line: number): Point => ({ x: xOfBeat(beat), y: lineY[line] })

  const placed: PlacedThrow[] = model.throws.map((t, index) => {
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
    }
  })

  // a node wherever a hand throws or catches: the beats of the ladder for the
  // hands that take part in them, and the landings that run past the end
  const nodes = new Map<string, PlacedNode>()
  const addNode = (beat: number, line: number, t?: LadderThrow) => {
    const key = `${beat}:${line}`
    const node = nodes.get(key) ?? {
      key,
      beat,
      line,
      site: model.period > 0 ? beat % model.period : beat,
      ghost: beat >= model.beats,
      at: point(beat, line),
    }
    if (t && !node.throw) node.throw = t
    nodes.set(key, node)
  }
  for (let beat = 0; beat < model.beats; beat++) {
    if (model.step === 2) {
      if (beat % 2 === 0)
        for (let hand = 0; hand < model.jugglers * 2; hand++) addNode(beat, lineOf(hand, hands))
    } else {
      for (let j = 0; j < model.jugglers; j++) addNode(beat, lineOf(j * 2 + (beat % 2), hands))
    }
  }
  for (const p of placed) {
    addNode(p.throw.beat, lineOf(p.throw.hand, hands), p.throw)
    const landing = Math.round(p.throw.beat + p.height)
    addNode(landing, lineOf(p.throw.to, hands))
  }

  const last = Math.max(model.beats - 1, ...placed.map((p) => (p.to.x - MARGIN) / BEAT_WIDTH))
  return {
    width: Math.max(300, MARGIN * 2 + Math.ceil(last) * BEAT_WIDTH),
    height: numbersY + BOTTOM - 20,
    lines,
    lineY,
    numbersY,
    nodes: [...nodes.values()].sort((a, b) => a.beat - b.beat || a.line - b.line),
    throws: placed,
  }
}
