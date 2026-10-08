import type { StateGraph } from '../model'
import type { Positions, SizeOpts, StaticLayout } from './types'

const NODE_MARGIN = 50

/**
 * Compare two state ids as states. Ids are read slot-by-slot (leftmost char =
 * next beat) and trailing zeros pad shorter ids, so "111" and "11100" compare
 * equal; the ground state (all props in the lowest slots) ranks smallest.
 * Non-state ids rank highest, ordered among themselves lexicographically.
 */
function cmpStateIds(a: string, b: string): number {
  const aState = /^\d+$/.test(a)
  const bState = /^\d+$/.test(b)
  if (!aState || !bState) {
    if (aState !== bState) return aState ? -1 : 1
    return a < b ? -1 : a > b ? 1 : 0
  }
  const len = Math.max(a.length, b.length)
  const ra = [...a.padEnd(len, '0')].reverse().join('')
  const rb = [...b.padEnd(len, '0')].reverse().join('')
  return ra < rb ? -1 : ra > rb ? 1 : 0
}

function concentricPositions(graph: StateGraph, opts?: SizeOpts): Positions {
  const width = opts?.width ?? 640
  const height = opts?.height ?? 480
  const cx = width / 2
  const cy = height / 2
  const positions: Positions = {}

  const ids = graph.nodes.map((n) => n.id)
  if (ids.length === 0) return positions

  // Center = ground state: the smallest id when read right to left ("11100"
  // reversed is 00111 = 7, smaller than any other 3-ball state).
  const center = ids.reduce((best, id) => (cmpStateIds(id, best) < 0 ? id : best), ids[0])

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
    ringIds.sort(cmpStateIds) // stable order within a ring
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
