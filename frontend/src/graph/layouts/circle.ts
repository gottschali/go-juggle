import type { StateGraph } from '../model'
import type { Positions, SizeOpts, StaticLayout } from './types'

const NODE_MARGIN = 50 // keep nodes off the viewbox edge

/** Binary value of a state encoding; non-binary ids sort last. */
function encVal(id: string): number {
  return /^[01]+$/.test(id) ? parseInt(id, 2) : Number.POSITIVE_INFINITY
}

function circlePositions(graph: StateGraph, opts?: SizeOpts): Positions {
  const width = opts?.width ?? 640
  const height = opts?.height ?? 480
  const cx = width / 2
  const cy = height / 2
  const positions: Positions = {}

  const ids = graph.nodes
    .map((n) => n.id)
    .sort((a, b) => encVal(a) - encVal(b) || (a < b ? -1 : a > b ? 1 : 0))

  if (ids.length === 0) return positions
  if (ids.length === 1) {
    positions[ids[0]] = { x: cx, y: cy }
    return positions
  }

  const r = Math.min(width, height) / 2 - NODE_MARGIN
  ids.forEach((id, i) => {
    const angle = (2 * Math.PI * i) / ids.length - Math.PI / 2
    positions[id] = { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) }
  })
  return positions
}

export const circleLayout: StaticLayout = {
  id: 'circle',
  kind: 'static',
  capabilities: { interactive: true, incremental: false, settleable: true },
  compute: circlePositions,
}
