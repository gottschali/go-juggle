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

export function straightPath(sx: number, sy: number, tx: number, ty: number): PathResult {
  const dx = tx - sx, dy = ty - sy
  const len = Math.sqrt(dx * dx + dy * dy) || 1
  const ex = tx - (dx / len) * (NODE_RADIUS + 3)
  const ey = ty - (dy / len) * (NODE_RADIUS + 3)
  return { d: `M ${sx} ${sy} L ${ex} ${ey}`, labelX: (sx + ex) / 2, labelY: (sy + ey) / 2 - 8 }
}

export function curvePath(sx: number, sy: number, tx: number, ty: number, perpOffset: number): PathResult {
  const dx = tx - sx, dy = ty - sy
  const len = Math.sqrt(dx * dx + dy * dy) || 1
  const cpx = (sx + tx) / 2 + (-dy / len) * perpOffset
  const cpy = (sy + ty) / 2 + (dx / len) * perpOffset
  const tdx = tx - cpx, tdy = ty - cpy
  const tlen = Math.sqrt(tdx * tdx + tdy * tdy) || 1
  const ex = tx - (tdx / tlen) * (NODE_RADIUS + 3)
  const ey = ty - (tdy / tlen) * (NODE_RADIUS + 3)
  return {
    d: `M ${sx} ${sy} Q ${cpx} ${cpy} ${ex} ${ey}`,
    labelX: 0.25 * sx + 0.5 * cpx + 0.25 * tx,
    labelY: 0.25 * sy + 0.5 * cpy + 0.25 * ty,
  }
}

export function edgePath(
  sx: number, sy: number, tx: number, ty: number, perpOffset: number, isSelfLoop: boolean,
): PathResult {
  if (isSelfLoop) return selfLoopPath(sx, sy)
  if (perpOffset === 0) return straightPath(sx, sy, tx, ty)
  return curvePath(sx, sy, tx, ty, perpOffset)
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
