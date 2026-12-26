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

/** A throw label as comparable heights: "5" is [5], "[42]" is [4, 2], "a" is [10]. */
function throwKey(label: string | undefined): number[] {
  return [...(label ?? '')].filter((c) => /[0-9a-z]/i.test(c)).map((c) => parseInt(c, 36))
}

function cmpThrowKeys(a: number[], b: number[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i]
  return a.length - b.length
}

/**
 * The order the states are first expanded in a depth-first search from the
 * center that takes the lowest throws first. Within a ring, nodes follow this
 * order, so a ring's neighbors tend to be reached from the same parents, as in
 * the state diagram visualiser this layout follows.
 */
function visitOrder(graph: StateGraph, center: string): Map<string, number> {
  const out = new Map<string, { to: string; key: number[] }[]>()
  for (const e of graph.edges) {
    if (!out.has(e.source)) out.set(e.source, [])
    out.get(e.source)?.push({ to: e.target, key: throwKey(e.label) })
  }
  const order = new Map<string, number>()
  const seen = new Set([center])
  const stack = [center]
  while (stack.length) {
    const cur = stack.pop() as string
    order.set(cur, order.size)
    const next = (out.get(cur) ?? []).sort((a, b) => cmpThrowKeys(a.key, b.key))
    for (const { to } of next) {
      if (!seen.has(to)) {
        seen.add(to)
        stack.push(to)
      }
    }
  }
  return order
}

function concentricPositions(graph: StateGraph, opts?: SizeOpts): Positions {
  const width = opts?.width ?? 640
  const height = opts?.height ?? 480
  const cx = width / 2
  const cy = height / 2
  const positions: Positions = {}

  const ids = graph.nodes.map((n) => n.id)
  if (ids.length === 0) return positions

  // Ring = state length: the slot of the highest ball, so the ring says how
  // high the pattern reaches next ("111" has length 3, "1101" length 4). The
  // ground state, the shortest, sits at the center. Rings are ranked, so a
  // length nobody has leaves no empty ring. Ids that are not states go on one
  // ring beyond the outermost.
  const stateLength = (id: string) => (/^\d+$/.test(id) ? id.replace(/0+$/, '').length : null)
  const lengths = [...new Set(ids.map(stateLength).filter((l): l is number => l !== null))].sort(
    (a, b) => a - b,
  )
  const dist = new Map<string, number>()
  for (const id of ids) {
    const len = stateLength(id)
    dist.set(id, len === null ? lengths.length : lengths.indexOf(len))
  }
  const maxDist = Math.max(...dist.values())

  const center = ids.reduce((best, id) => (cmpStateIds(id, best) < 0 ? id : best), ids[0])
  const order = visitOrder(graph, center)

  // Group by ring.
  const rings = new Map<number, string[]>()
  for (const id of ids) {
    const d = dist.get(id) as number
    if (!rings.has(d)) rings.set(d, [])
    rings.get(d)?.push(id)
  }

  const ringGap = maxDist > 0 ? (Math.min(width, height) / 2 - NODE_MARGIN) / maxDist : 0
  for (const [d, ringIds] of rings) {
    ringIds.sort(
      (a, b) => (order.get(a) ?? Infinity) - (order.get(b) ?? Infinity) || cmpStateIds(a, b),
    )
    if (d === 0 && ringIds.length === 1) {
      positions[ringIds[0]] = { x: cx, y: cy }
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
