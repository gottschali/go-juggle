import type { StateGraph } from '../model'
import type { Positions, SizeOpts, StaticLayout } from './types'

const NODE_MARGIN = 50

/** Binary value of a state encoding; non-binary ids rank lowest as center candidates. */
function encVal(id: string): number {
  return /^[01]+$/.test(id) ? parseInt(id, 2) : -1
}

function concentricPositions(graph: StateGraph, opts?: SizeOpts): Positions {
  const width = opts?.width ?? 640
  const height = opts?.height ?? 480
  const cx = width / 2
  const cy = height / 2
  const positions: Positions = {}

  const ids = graph.nodes.map((n) => n.id)
  if (ids.length === 0) return positions

  // Center = ground state (largest binary encoding); fallback to the first node.
  const center = ids.reduce((best, id) => (encVal(id) > encVal(best) ? id : best), ids[0])

  // Directed adjacency.
  const adj = new Map<string, string[]>()
  for (const id of ids) adj.set(id, [])
  for (const e of graph.edges) adj.get(e.source)?.push(e.target)

  // BFS distance from the center over directed edges.
  const dist = new Map<string, number>([[center, 0]])
  const queue: string[] = [center]
  while (queue.length) {
    const cur = queue.shift() as string
    const d = dist.get(cur) as number
    for (const next of adj.get(cur) ?? []) {
      if (!dist.has(next)) {
        dist.set(next, d + 1)
        queue.push(next)
      }
    }
  }

  // Any node unreachable in BFS goes one ring beyond the deepest reached.
  let maxDist = 0
  for (const d of dist.values()) maxDist = Math.max(maxDist, d)
  for (const id of ids) if (!dist.has(id)) dist.set(id, maxDist + 1)
  for (const d of dist.values()) maxDist = Math.max(maxDist, d)

  // Group by ring.
  const rings = new Map<number, string[]>()
  for (const id of ids) {
    const d = dist.get(id) as number
    if (!rings.has(d)) rings.set(d, [])
    rings.get(d)?.push(id)
  }

  const ringGap = maxDist > 0 ? (Math.min(width, height) / 2 - NODE_MARGIN) / maxDist : 0
  for (const [d, ringIds] of rings) {
    ringIds.sort((a, b) => encVal(b) - encVal(a)) // stable order within a ring
    if (d === 0) {
      for (const id of ringIds) positions[id] = { x: cx, y: cy }
      continue
    }
    const radius = ringGap * d
    ringIds.forEach((id, i) => {
      const angle = (2 * Math.PI * i) / ringIds.length - Math.PI / 2
      positions[id] = { x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle) }
    })
  }
  return positions
}

export const concentricLayout: StaticLayout = {
  id: 'concentric',
  kind: 'static',
  capabilities: { interactive: true, incremental: false, settleable: true },
  compute: concentricPositions,
}
