export const NODE_RADIUS = 20
import { canvasEdgePalette, edgePalette } from '../../colors'

export interface PathResult {
  d: string
  labelX: number
  labelY: number
  /** Where a line or curve ends, and the unit direction it ends in: for an arrowhead drawn there. */
  tip?: { x: number; y: number }
  dir?: { x: number; y: number }
}

/**
 * A loop on a node, drawn above it; `slot` turns it around the node, so a state
 * with several self loops (a sync graph has them) draws each in a place of its own.
 */
export function selfLoopPath(x: number, y: number, slot = 0): PathResult {
  const r = 22
  const angle = slot * LOOP_SLOT_ANGLE
  const turn = (px: number, py: number) => {
    const dx = px - x,
      dy = py - y
    return {
      x: x + dx * Math.cos(angle) - dy * Math.sin(angle),
      y: y + dx * Math.sin(angle) + dy * Math.cos(angle),
    }
  }
  const from = turn(x - 6, y - NODE_RADIUS + 2)
  const to = turn(x + 6, y - NODE_RADIUS + 2)
  const label = turn(x, y - NODE_RADIUS - r * 1.8)
  return {
    d: `M ${from.x} ${from.y} A ${r} ${r} 0 1 1 ${to.x} ${to.y}`,
    labelX: label.x,
    labelY: label.y,
  }
}

/** How far each further self loop of a node is turned from the last. */
export const LOOP_SLOT_ANGLE = (2 * Math.PI) / 3

// `clearance` is how far the line stops short of the target point (so it
// doesn't run under an arrowhead or a node's own glyph). Defaults to the
// circular-node pullback used by the force-directed renderers; callers whose
// nodes fully cover the line's tail (e.g. a rect-node diagram drawn with
// edges under nodes) can pass 0.
const DEFAULT_CLEARANCE = NODE_RADIUS + 3

export function straightPath(
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  clearance = DEFAULT_CLEARANCE,
): PathResult {
  const dx = tx - sx,
    dy = ty - sy
  const len = Math.sqrt(dx * dx + dy * dy) || 1
  const ex = tx - (dx / len) * clearance
  const ey = ty - (dy / len) * clearance
  return {
    d: `M ${sx} ${sy} L ${ex} ${ey}`,
    labelX: (sx + ex) / 2,
    labelY: (sy + ey) / 2 - 8,
    tip: { x: ex, y: ey },
    dir: { x: dx / len, y: dy / len },
  }
}

export function curvePath(
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  perpOffset: number,
  clearance = DEFAULT_CLEARANCE,
): PathResult {
  const dx = tx - sx,
    dy = ty - sy
  const len = Math.sqrt(dx * dx + dy * dy) || 1
  const cpx = (sx + tx) / 2 + (-dy / len) * perpOffset
  const cpy = (sy + ty) / 2 + (dx / len) * perpOffset
  const tdx = tx - cpx,
    tdy = ty - cpy
  const tlen = Math.sqrt(tdx * tdx + tdy * tdy) || 1
  const ex = tx - (tdx / tlen) * clearance
  const ey = ty - (tdy / tlen) * clearance
  return {
    d: `M ${sx} ${sy} Q ${cpx} ${cpy} ${ex} ${ey}`,
    labelX: 0.25 * sx + 0.5 * cpx + 0.25 * tx,
    labelY: 0.25 * sy + 0.5 * cpy + 0.25 * ty,
    tip: { x: ex, y: ey },
    dir: { x: tdx / tlen, y: tdy / tlen },
  }
}

export function edgePath(
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  perpOffset: number,
  isSelfLoop: boolean,
  clearance = DEFAULT_CLEARANCE,
): PathResult {
  // A self loop's `perpOffset` is which of its node's loops it is.
  if (isSelfLoop) return selfLoopPath(sx, sy, perpOffset)
  if (perpOffset === 0) return straightPath(sx, sy, tx, ty, clearance)
  return curvePath(sx, sy, tx, ty, perpOffset, clearance)
}

// Throw-height palette shared by every renderer that colors state-graph
// transitions by height (the SVG interactive renderer, the canvas animator,
// and any diagram that opts into "color by height").
const EDGE_COLORS = edgePalette

export function edgeColor(height: number): string {
  return EDGE_COLORS[Math.abs(height) % EDGE_COLORS.length]
}

/** The colors of an edge's throws, one per distinct color: more than one makes a gradient. */
export function edgeColors(heights: number[]): string[] {
  return [...new Set(heights.map(edgeColor))]
}

// Literal (non-CSS-variable) palette for canvas rendering, where `var(--mantine-color-*)`
// cannot be resolved. Chosen to roughly match the Mantine "-5" shades used by the SVG
// renderer's own edgeColor, indexed the same way (by throw height, modulo palette length).
const CANVAS_EDGE_COLORS = canvasEdgePalette

export function canvasEdgeColor(height: number): string {
  return CANVAS_EDGE_COLORS[Math.abs(height) % CANVAS_EDGE_COLORS.length]
}

/** The canvas colors of an edge's throws, one per distinct color. */
export function canvasEdgeColors(heights: number[]): string[] {
  return [...new Set(heights.map(canvasEdgeColor))]
}
