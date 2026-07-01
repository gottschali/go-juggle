// Pure logic for siteswap state graph enumeration and pattern derivation.
// No React/DOM/D3 dependencies — importable in tests or non-browser contexts.
//
// Ported from the original MUI component and the Go backend logic in
// pkg/siteswap/states.go.

import type {
  GraphOverlay,
  StateEdge as ModelStateEdge,
  StateGraph as ModelStateGraph,
  StateNode as ModelStateNode,
} from '../graph/model'
import { parseVanillaThrows, throwToChar } from './siteswapNotation'

export type { GraphOverlay }
// Re-exported for graph modules that treat this file as the siteswap entry point.
export { throwToChar }

/** Siteswap-specific node metadata. */
export interface SiteswapNodeMeta {
  props?: number
}

/** Siteswap-specific edge metadata (the throw height is the linchpin value). */
export interface SiteswapEdgeMeta {
  /** Throw height (0 = zap/pass, 1..height). For multiplex, the first throw. */
  height: number
  isSelfLoop: boolean
  /** 0.5 for self-loops, 0.1 for regular arcs (used by the renderer). */
  curvature: number
}

export type StateNode = ModelStateNode<SiteswapNodeMeta>
export type StateEdge = ModelStateEdge<SiteswapEdgeMeta>
export type StateGraphData = ModelStateGraph<SiteswapNodeMeta, SiteswapEdgeMeta>

export type StateGraphResult =
  | { ok: true; data: StateGraphData }
  | { ok: false; error: string }

/** Stable id for a directed edge — equals the legacy `makeEdgeKey` value. */
export function makeEdgeId(source: string, target: string, label: string): string {
  return `${source}:${target}:${label}`
}

/**
 * Validate inputs and compute the full siteswap state graph for
 * `balls` props with a maximum throw height of `height`.
 */
export function computeStateGraph(balls: number, height: number): StateGraphResult {
  if (!Number.isInteger(balls) || !Number.isInteger(height))
    return { ok: false, error: 'Height and balls must be integers' }
  if (balls < 0) return { ok: false, error: 'Negative number of balls' }
  if (height < 1) return { ok: false, error: 'Height is too small (minimum 1)' }
  if (balls > height) return { ok: false, error: 'More balls than maximum throw height' }
  if (balls > 20) return { ok: false, error: 'Too many balls (maximum 20)' }
  if (height > 20) return { ok: false, error: 'Height too large (maximum 20)' }

  const nodes = enumerateStates(balls, height)
  const edges = computeEdges(nodes, height)
  return { ok: true, data: { nodes, edges } }
}

type Bit = 0 | 1

function enumerateStates(balls: number, height: number): StateNode[] {
  const nodes: StateNode[] = []
  const state: Bit[] = new Array<Bit>(height)

  function recurse(remainingBalls: number, index: number) {
    if (index === height) {
      if (remainingBalls === 0) nodes.push({ id: state.join('') })
      return
    }
    state[index] = 1
    recurse(remainingBalls - 1, index + 1)
    state[index] = 0
    recurse(remainingBalls, index + 1)
  }

  recurse(balls, 0)
  return nodes
}

function computeEdges(nodes: StateNode[], height: number): StateEdge[] {
  const nodeSet = new Set(nodes.map((n) => n.id))
  const edges: StateEdge[] = []

  const push = (source: string, target: string, h: number) => {
    const isSelfLoop = source === target
    const label = throwToChar(h)
    edges.push({
      id: makeEdgeId(source, target, label),
      source,
      target,
      label,
      meta: { height: h, isSelfLoop, curvature: isSelfLoop ? 0.5 : 0.1 },
    })
  }

  for (const { id: vertex } of nodes) {
    if (vertex[0] === '0') {
      // Can only throw a 0 (zap): shift left, append 0
      const nextNode = vertex.substring(1) + '0'
      if (nodeSet.has(nextNode)) push(vertex, nextNode, 0)
    } else {
      // Ball is in hand: try every landing slot t = 1..height
      const tempNode = vertex + '0'
      for (let t = 1; t <= height; t++) {
        if (tempNode[t] === '0') {
          const nextState =
            tempNode.substring(1, t) + '1' + tempNode.substring(t + 1, height + 1)
          if (nodeSet.has(nextState)) push(vertex, nextState, t)
        }
      }
    }
  }

  return edges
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

export interface TraceResult {
  /** State IDs visited by the pattern, in order. */
  states: string[]
  /** Edge ids forming the pattern cycle. */
  keys: Set<string>
  edgeIds: string[]
}

function traceFromNode(
  startId: string,
  throws: number[],
  edgeMap: Map<string, StateEdge>,
): TraceResult | null {
  const states: string[] = []
  const keys = new Set<string>()
  const edgeIds: string[] = []
  let current = startId

  for (const h of throws) {
    const edge = edgeMap.get(`${current}:${h}`)
    if (!edge) return null
    states.push(current)
    keys.add(edge.id)
    edgeIds.push(edge.id)
    current = edge.target
  }

  return current === startId ? { states, keys, edgeIds } : null
}

/**
 * Trace a siteswap notation through a pre-computed state graph and return
 * the states visited and the edge ids that form the pattern cycle.
 * Returns null if the pattern cannot be traced in the given graph.
 */
export function findPatternTrace(
  notation: string,
  data: StateGraphData,
): TraceResult | null {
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

export interface PatternWalk {
  stateIds: string[]
  edgeIds: string[]
}

/**
 * Trace a siteswap notation and return the ordered (stateId, edgeId) step
 * sequence — the walk the animator plays back. Returns null if the pattern
 * cannot be traced in the given graph.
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
    if (result) return { stateIds: result.states, edgeIds: result.edgeIds }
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
  const trace = findPatternTrace(notation, data)
  if (!trace) return null
  return { highlightPath: { nodeIds: trace.states, edgeIds: [...trace.keys] } }
}
