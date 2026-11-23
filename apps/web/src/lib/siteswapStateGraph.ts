// Pure logic for siteswap pattern derivation and tracing on state graphs.
// No React/DOM/D3 dependencies - importable in tests or non-browser contexts.
//
// Graph enumeration itself lives in the Go library (pkg/siteswap) and reaches
// the frontend through the WASM module (fetchGraphJSON); this module only
// operates on the resulting StateGraphData.

import type {
  GraphOverlay,
  StateEdge as ModelStateEdge,
  StateGraph as ModelStateGraph,
  StateNode as ModelStateNode,
} from '../graph/model'
import {
  labelHeights,
  parseMultiplexBeats,
  parseSyncBeats,
  parseVanillaThrows,
  throwToChar,
} from './siteswapNotation'

export type { GraphOverlay }

/** Siteswap-specific node metadata. */
export interface SiteswapNodeMeta {
  props?: number
  /** The ground state of its prop count: every beat has one landing. */
  ground?: boolean
}

/** Siteswap-specific edge metadata (the throw height is the linchpin value). */
export interface SiteswapEdgeMeta {
  /** Throw height (0 = zap/pass, 1..height). For multiplex, the first throw. */
  height: number
  isSelfLoop: boolean
}

export type StateNode = ModelStateNode<SiteswapNodeMeta>
export type StateEdge = ModelStateEdge<SiteswapEdgeMeta>
export type StateGraphData = ModelStateGraph<SiteswapNodeMeta, SiteswapEdgeMeta>

/** Stable id for a directed edge - equals the legacy `makeEdgeKey` value. */
export function makeEdgeId(source: string, target: string, label: string): string {
  return `${source}:${target}:${label}`
}

/**
 * Given a set of selected edges, attempt to derive a siteswap pattern by
 * walking the unique directed cycle they form.
 *
 * Returns the pattern string (e.g. "531") if the edges form a valid cycle,
 * or `null` if they are not a consistent closed path.
 */
export function derivePattern(selectedEdges: ReadonlySet<StateEdge>): string | null {
  if (selectedEdges.size === 0) return null

  const bySource = new Map<string, StateEdge>()
  const byTarget = new Map<string, StateEdge>()
  let maxEdge: StateEdge | null = null
  let maxHeight = -1

  for (const edge of selectedEdges) {
    bySource.set(edge.source, edge)
    byTarget.set(edge.target, edge)
    if (edge.meta!.height > maxHeight) {
      maxHeight = edge.meta!.height
      maxEdge = edge
    }
  }

  if (!maxEdge) return null

  const pattern: string[] = []
  let current: StateEdge = maxEdge

  for (let i = 0; i < byTarget.size - 1; i++) {
    const next = bySource.get(current.target)
    if (!next) return null
    pattern.push(current.label ?? throwToChar(current.meta!.height))
    current = next
  }

  if (current.target !== maxEdge.source) return null
  pattern.push(current.label ?? throwToChar(current.meta!.height))

  return pattern.join('')
}

// ---------------------------------------------------------------------------
// Pattern tracing helpers (operate on pre-computed StateGraphData)
// ---------------------------------------------------------------------------

export interface PatternWalk {
  /** State IDs visited by the pattern, in order. */
  stateIds: string[]
  /** Edge ids of each step, in order (repeated throws repeat their edge id). */
  edgeIds: string[]
}

function traceFromNode(
  startId: string,
  steps: string[],
  edgeMap: Map<string, StateEdge>,
): PatternWalk | null {
  const stateIds: string[] = []
  const edgeIds: string[] = []
  let current = startId

  for (const step of steps) {
    const edge = edgeMap.get(`${current}:${step}`)
    if (!edge) return null
    stateIds.push(current)
    edgeIds.push(edge.id)
    current = edge.target
  }

  return current === startId ? { stateIds, edgeIds } : null
}

/**
 * Trace a siteswap notation through a pre-computed state graph and return
 * the ordered (stateId, edgeId) step sequence - the walk the animator plays
 * back. Returns null if the pattern cannot be traced in the given graph.
 */
export function walkPattern(notation: string, data: StateGraphData): PatternWalk | null {
  // A vanilla throw is told apart by its height; a sync pair by its label,
  // since (4,4) and (4x,4x) have the same heights; a multiplex beat by the
  // heights it throws, in whatever order the graph writes them.
  const syncBeats = parseSyncBeats(notation)
  const vanilla = syncBeats ? null : parseVanillaThrows(notation)
  const multiplexBeats = syncBeats || vanilla ? null : parseMultiplexBeats(notation)
  const sorted = (heights: number[]) => [...heights].sort((a, b) => b - a).join(',')
  const steps = syncBeats ?? vanilla?.map(String) ?? multiplexBeats?.map(sorted)
  if (!steps) return null

  const edgeMap = new Map<string, StateEdge>()
  for (const e of data.edges) {
    let step: string
    if (syncBeats) step = e.label ?? ''
    else if (multiplexBeats) step = sorted(labelHeights(e.label ?? '') ?? [e.meta!.height])
    else step = String(e.meta!.height)
    edgeMap.set(`${e.source}:${step}`, e)
  }

  for (const node of data.nodes) {
    const result = traceFromNode(node.id, steps, edgeMap)
    if (result) return result
  }
  return null
}

/**
 * Build a GraphOverlay that highlights the cycle a siteswap notation traces
 * through the graph. Returns null if the pattern cannot be traced.
 */
export function buildPatternOverlay(notation: string, data: StateGraphData): GraphOverlay | null {
  const walk = walkPattern(notation, data)
  if (!walk) return null
  return { highlightPath: { nodeIds: walk.stateIds, edgeIds: [...new Set(walk.edgeIds)] } }
}

// ---------------------------------------------------------------------------
// Pruning to cycles
// ---------------------------------------------------------------------------

/**
 * The part of graph that some pattern can use: the throws on a cycle and
 * the states they join. With heights left out, some states can no longer
 * be left (or reached) and some throws lead only to them, e.g. excluding
 * 0, 3 and 4 with 3 balls up to height 5 leaves 01011, 00111 and 01101 as
 * dead ends. A throw is on a cycle exactly when both its states are in
 * one strongly connected component, so the rest is dropped.
 */
export function onCycles<N, E>(
  graph: { nodes: N[]; edges: E[] },
  id: (n: N) => string,
  ends: (e: E) => [string, string],
) {
  // Kosaraju, iteratively: finish order on the graph, then components on its reverse.
  const out = new Map<string, string[]>()
  const into = new Map<string, string[]>()
  for (const n of graph.nodes) {
    out.set(id(n), [])
    into.set(id(n), [])
  }
  for (const e of graph.edges) {
    const [s, t] = ends(e)
    out.get(s)?.push(t)
    into.get(t)?.push(s)
  }
  const order: string[] = []
  const seen = new Set<string>()
  for (const start of out.keys()) {
    if (seen.has(start)) continue
    seen.add(start)
    const stack: [string, number][] = [[start, 0]]
    while (stack.length > 0) {
      const top = stack[stack.length - 1]
      const next = out.get(top[0])![top[1]++]
      if (next === undefined) {
        order.push(top[0])
        stack.pop()
      } else if (!seen.has(next)) {
        seen.add(next)
        stack.push([next, 0])
      }
    }
  }
  const component = new Map<string, number>()
  for (let i = order.length - 1; i >= 0; i--) {
    const root = order[i]
    if (component.has(root)) continue
    component.set(root, i)
    const stack = [root]
    while (stack.length > 0) {
      for (const prev of into.get(stack.pop()!)!) {
        if (!component.has(prev)) {
          component.set(prev, i)
          stack.push(prev)
        }
      }
    }
  }
  const edges = graph.edges.filter((e) => {
    const [s, t] = ends(e)
    return component.has(s) && component.get(s) === component.get(t)
  })
  const used = new Set(edges.flatMap(ends))
  return { nodes: graph.nodes.filter((n) => used.has(id(n))), edges }
}

/**
 * The multiplex throws a graph has, as its edges label them ("[43]"), in
 * order: the chips the height filter offers beside the plain heights.
 */
export function multiplexThrows(graph: StateGraphData): string[] {
  const labels = new Set<string>()
  for (const e of graph.edges) if (e.label?.startsWith('[')) labels.add(e.label)
  return [...labels].sort((a, b) => {
    const [x, y] = [a, b].map((l) => labelHeights(l) ?? [])
    return Math.max(...x) - Math.max(...y) || a.localeCompare(b)
  })
}

/**
 * The graph without throws of the given heights, wherever they are thrown
 * (excluding 3 drops [43] too), and without the multiplex throws named in
 * `excludeThrows` ("[43]"); and, if hideDeadEnds, without the states and
 * throws that leaves no pattern able to use.
 */
export function withoutHeights(
  graph: StateGraphData,
  excludeHeights: number[] | undefined,
  hideDeadEnds: boolean,
  excludeThrows: string[] = [],
): StateGraphData {
  const edges = graph.edges.filter((e) => {
    if (e.label && excludeThrows.includes(e.label)) return false
    const heights = labelHeights(e.label ?? '') ?? [e.meta!.height]
    return !heights.some((h) => excludeHeights?.includes(h))
  })
  const filtered = (excludeHeights?.length ?? 0) > 0 || excludeThrows.length > 0
  return hideDeadEnds && filtered
    ? onCycles(
        { nodes: graph.nodes, edges },
        (n) => n.id,
        (e) => [e.source, e.target],
      )
    : { nodes: graph.nodes, edges }
}

// ---------------------------------------------------------------------------
// Neighbourhoods
// ---------------------------------------------------------------------------

/**
 * The part of a graph within `depth` throws of a state, in either direction:
 * the states that can be reached from it or that reach it in at most that many
 * throws, and the throws between them.
 */
export function neighbourhood(
  data: StateGraphData,
  stateId: string,
  depth: number,
): StateGraphData {
  const { near } = spread(data, stateId, depth)
  return {
    nodes: data.nodes.filter((n) => near.has(n.id)),
    edges: data.edges.filter((e) => near.has(e.source) && near.has(e.target)),
  }
}

/**
 * How many throws, in either direction, the farthest state connected to
 * `stateId` is from it: a neighbourhood any deeper is the same graph.
 */
export function reach(data: StateGraphData, stateId: string): number {
  return spread(data, stateId, Infinity).depth
}

// A breadth-first spread from a state over the throws taken either way, for
// at most maxDepth steps: the states it reached, and how many steps found new ones.
function spread(data: StateGraphData, stateId: string, maxDepth: number) {
  const near = new Set([stateId])
  let frontier = [stateId]
  let depth = 0
  while (depth < maxDepth && frontier.length > 0) {
    const next: string[] = []
    for (const e of data.edges) {
      for (const [from, to] of [
        [e.source, e.target],
        [e.target, e.source],
      ]) {
        if (frontier.includes(from) && !near.has(to)) {
          near.add(to)
          next.push(to)
        }
      }
    }
    if (next.length === 0) break
    frontier = next
    depth++
  }
  return { near, depth }
}
