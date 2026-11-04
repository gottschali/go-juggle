// The Siteswap Explorer's graph as the page holds it: canonical patterns (as
// notation, which is also their id) joined by undirected swap or repeat edges.
// The patterns, the moves between them and the fill all come from the Go
// library; this is only the container the panel and the graph view share.

import { parseVanillaThrows } from './siteswapNotation'

export interface PatternNode {
  id: string
  throws: number[]
  period: number
}

export type PatternEdgeKind = 'swap' | 'repeat'

/** An undirected edge, stored once with `a < b` by node id. */
export interface PatternEdge {
  id: string
  a: string
  b: string
  kind: PatternEdgeKind
}

export interface PatternGraph {
  nodes: Record<string, PatternNode>
  edges: PatternEdge[]
}

export function makeNode(pattern: string): PatternNode {
  const throws = parseVanillaThrows(pattern) ?? []
  return { id: pattern, throws, period: throws.length }
}

export function edgeId(a: string, b: string, kind: PatternEdgeKind): string {
  const [lo, hi] = a < b ? [a, b] : [b, a]
  return `${lo}|${hi}|${kind}`
}

/** Adds a node if missing; returns the (possibly unchanged) node map. */
export function withNode(
  nodes: Record<string, PatternNode>,
  pattern: string,
): Record<string, PatternNode> {
  if (nodes[pattern]) return nodes
  return { ...nodes, [pattern]: makeNode(pattern) }
}

/** Adds an undirected edge if missing (self-loops are dropped). */
export function withEdge(
  edges: PatternEdge[],
  a: string,
  b: string,
  kind: PatternEdgeKind,
): PatternEdge[] {
  if (a === b) return edges
  const id = edgeId(a, b, kind)
  if (edges.some((e) => e.id === id)) return edges
  const [lo, hi] = a < b ? [a, b] : [b, a]
  return [...edges, { id, a: lo, b: hi, kind }]
}

export function rootGraph(pattern: string): PatternGraph {
  return { nodes: { [pattern]: makeNode(pattern) }, edges: [] }
}
