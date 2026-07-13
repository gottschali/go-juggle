export const NODE_RADIUS = 20

export interface PathResult {
  d: string
  labelX: number
  labelY: number
}

export function selfLoopPath(x: number, y: number): PathResult {
  const r = 22
  return {
    d: `M ${x - 6} ${y - NODE_RADIUS + 2} A ${r} ${r} 0 1 1 ${x + 6} ${y - NODE_RADIUS + 2}`,
    labelX: x,
    labelY: y - NODE_RADIUS - r * 1.8,
  }
}

// `clearance` is how far the line stops short of the target point (so it
// doesn't run under an arrowhead or a node's own glyph). Defaults to the
// circular-node pullback used by the force-directed renderers; callers whose
// nodes fully cover the line's tail (e.g. a rect-node diagram drawn with
// edges under nodes) can pass 0.
const DEFAULT_CLEARANCE = NODE_RADIUS + 3

export function straightPath(
  sx: number, sy: number, tx: number, ty: number, clearance = DEFAULT_CLEARANCE,
): PathResult {
  const dx = tx - sx, dy = ty - sy
  const len = Math.sqrt(dx * dx + dy * dy) || 1
  const ex = tx - (dx / len) * clearance
  const ey = ty - (dy / len) * clearance
  return { d: `M ${sx} ${sy} L ${ex} ${ey}`, labelX: (sx + ex) / 2, labelY: (sy + ey) / 2 - 8 }
}

export function curvePath(
  sx: number, sy: number, tx: number, ty: number, perpOffset: number, clearance = DEFAULT_CLEARANCE,
): PathResult {
  const dx = tx - sx, dy = ty - sy
  const len = Math.sqrt(dx * dx + dy * dy) || 1
  const cpx = (sx + tx) / 2 + (-dy / len) * perpOffset
  const cpy = (sy + ty) / 2 + (dx / len) * perpOffset
  const tdx = tx - cpx, tdy = ty - cpy
  const tlen = Math.sqrt(tdx * tdx + tdy * tdy) || 1
  const ex = tx - (tdx / tlen) * clearance
  const ey = ty - (tdy / tlen) * clearance
  return {
    d: `M ${sx} ${sy} Q ${cpx} ${cpy} ${ex} ${ey}`,
    labelX: 0.25 * sx + 0.5 * cpx + 0.25 * tx,
    labelY: 0.25 * sy + 0.5 * cpy + 0.25 * ty,
  }
}

export function edgePath(
  sx: number, sy: number, tx: number, ty: number, perpOffset: number, isSelfLoop: boolean, clearance = DEFAULT_CLEARANCE,
): PathResult {
  if (isSelfLoop) return selfLoopPath(sx, sy)
  if (perpOffset === 0) return straightPath(sx, sy, tx, ty, clearance)
  return curvePath(sx, sy, tx, ty, perpOffset, clearance)
}

// Throw-height palette shared by every renderer that colors state-graph
// transitions by height (the SVG interactive renderer, the canvas animator,
// and any diagram that opts into "color by height").
const EDGE_COLORS = [
  'var(--mantine-color-blue-5)',
  'var(--mantine-color-yellow-5)',
  'var(--mantine-color-cyan-5)',
  'var(--mantine-color-green-5)',
  'var(--mantine-color-orange-5)',
  'var(--mantine-color-red-5)',
  'var(--mantine-color-grape-5)',
  'var(--mantine-color-pink-5)',
]

export function edgeColor(height: number): string {
  return EDGE_COLORS[Math.abs(height) % EDGE_COLORS.length]
}

// Literal (non-CSS-variable) palette for canvas rendering, where `var(--mantine-color-*)`
// cannot be resolved. Chosen to roughly match the Mantine "-5" shades used by the SVG
// renderer's own edgeColor, indexed the same way (by throw height, modulo palette length).
const CANVAS_EDGE_COLORS = [
  '#4dabf7', // blue
  '#fcc419', // yellow
  '#3bc9db', // cyan
  '#51cf66', // green
  '#ff922b', // orange
  '#fa5252', // red
  '#cc5de8', // grape
  '#f783ac', // pink
]

export function canvasEdgeColor(height: number): string {
  return CANVAS_EDGE_COLORS[Math.abs(height) % CANVAS_EDGE_COLORS.length]
}
