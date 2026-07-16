// Pure logic for siteswap pattern derivation and tracing on state graphs.
// No React/DOM/D3 dependencies — importable in tests or non-browser contexts.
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
import { parseVanillaThrows, throwToChar } from './siteswapNotation'

export type { GraphOverlay }

/** Siteswap-specific node metadata. */
export interface SiteswapNodeMeta {
  props?: number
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

/** Stable id for a directed edge — equals the legacy `makeEdgeKey` value. */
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
  throws: number[],
  edgeMap: Map<string, StateEdge>,
): PatternWalk | null {
  const stateIds: string[] = []
  const edgeIds: string[] = []
  let current = startId

  for (const h of throws) {
    const edge = edgeMap.get(`${current}:${h}`)
    if (!edge) return null
    stateIds.push(current)
    edgeIds.push(edge.id)
    current = edge.target
  }

  return current === startId ? { stateIds, edgeIds } : null
}

/**
 * Trace a siteswap notation through a pre-computed state graph and return
 * the ordered (stateId, edgeId) step sequence — the walk the animator plays
 * back. Returns null if the pattern cannot be traced in the given graph.
 */
export function walkPattern(notation: string, data: StateGraphData): PatternWalk | null {
  const throws = parseVanillaThrows(notation)
  if (!throws) return null

  const edgeMap = new Map<string, StateEdge>()
  for (const e of data.edges) {
    edgeMap.set(`${e.source}:${e.meta!.height}`, e)
  }

  for (const node of data.nodes) {
    const result = traceFromNode(node.id, throws, edgeMap)
    if (result) return result
  }
  return null
}

/**
 * Build a GraphOverlay that highlights the cycle a siteswap notation traces
 * through the graph. Returns null if the pattern cannot be traced.
 */
export function buildPatternOverlay(
  notation: string,
  data: StateGraphData,
): GraphOverlay | null {
  const walk = walkPattern(notation, data)
  if (!walk) return null
  return { highlightPath: { nodeIds: walk.stateIds, edgeIds: [...new Set(walk.edgeIds)] } }
}
