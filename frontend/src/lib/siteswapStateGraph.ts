// Pure logic for siteswap state graph enumeration and pattern derivation.
// No React/DOM/D3 dependencies — importable in tests or non-browser contexts.
//
// Ported from the original MUI component and the Go backend logic in
// pkg/siteswap/states.go.

export interface StateNode {
  id: string
}

export interface StateEdge {
  source: string
  target: string
  /** Throw height (0 = zap/pass, 1–height). For multiplex, encodes the first throw only. */
  label: number
  /** Full display label, e.g. "[42]" for multiplex. When absent, derived from `label`. */
  displayLabel?: string
  /** 0.5 for self-loops, 0.1 for regular arcs */
  curvature: number
  isSelfLoop: boolean
}

export interface StateGraphData {
  nodes: StateNode[]
  edges: StateEdge[]
}

export type StateGraphResult =
  | { ok: true; data: StateGraphData }
  | { ok: false; error: string }

/** Render a throw height as a siteswap character (0-9, then a, b, … for ≥10). */
export function throwToChar(value: number): string {
  if (!Number.isFinite(value) || value < 0) return ''
  if (value < 10) return String(value)
  return String.fromCharCode('a'.charCodeAt(0) + value - 10)
}

/** Stable string key identifying a directed edge. */
export function makeEdgeKey(e: StateEdge): string {
  return `${e.source}:${e.target}:${e.displayLabel ?? e.label}`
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

  for (const { id: vertex } of nodes) {
    if (vertex[0] === '0') {
      // Can only throw a 0 (zap): shift left, append 0
      const nextNode = vertex.substring(1) + '0'
      if (nodeSet.has(nextNode)) {
        edges.push({ source: vertex, target: nextNode, label: 0, curvature: 0.1, isSelfLoop: nextNode === vertex })
      }
    } else {
      // Ball is in hand: try every landing slot t = 1..height
      const tempNode = vertex + '0'
      for (let t = 1; t <= height; t++) {
        if (tempNode[t] === '0') {
          const nextState =
            tempNode.substring(1, t) + '1' + tempNode.substring(t + 1, height + 1)
          if (nodeSet.has(nextState)) {
            const isSelfLoop = nextState === vertex
            edges.push({
              source: vertex,
              target: nextState,
              label: t,
              curvature: isSelfLoop ? 0.5 : 0.1,
              isSelfLoop,
            })
          }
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
  let maxLabel = -1

  for (const edge of selectedEdges) {
    bySource.set(edge.source, edge)
    byTarget.set(edge.target, edge)
    if (edge.label > maxLabel) {
      maxLabel = edge.label
      maxEdge = edge
    }
  }

  if (!maxEdge) return null

  const pattern: string[] = []
  let current: StateEdge = maxEdge

  for (let i = 0; i < byTarget.size - 1; i++) {
    const next = bySource.get(current.target)
    if (!next) return null
    pattern.push(current.displayLabel ?? throwToChar(current.label))
    current = next
  }

  if (current.target !== maxEdge.source) return null
  pattern.push(current.displayLabel ?? throwToChar(current.label))

  return pattern.join('')
}

// ---------------------------------------------------------------------------
// Pattern tracing helpers (operate on pre-computed StateGraphData)
// ---------------------------------------------------------------------------

function parseThrows(notation: string): number[] | null {
  const result: number[] = []
  for (const c of notation) {
    const n = parseInt(c, 36)
    if (!Number.isFinite(n)) return null
    result.push(n)
  }
  return result.length > 0 ? result : null
}

interface TraceResult {
  states: string[]
  keys: Set<string>
}

function traceFromNode(
  startId: string,
  throws: number[],
  edgeMap: Map<string, StateEdge>,
): TraceResult | null {
  const states: string[] = []
  const keys = new Set<string>()
  let current = startId

  for (const h of throws) {
    const edge = edgeMap.get(`${current}:${h}`)
    if (!edge) return null
    states.push(current)
    keys.add(makeEdgeKey(edge))
    current = edge.target
  }

  return current === startId ? { states, keys } : null
}

/**
 * Trace a siteswap notation through a pre-computed state graph and return
 * the set of edge keys that form the pattern cycle.
 * Returns null if the pattern cannot be traced in the given graph.
 */
export function findPatternEdgeKeys(
  notation: string,
  data: StateGraphData,
): Set<string> | null {
  const throws = parseThrows(notation)
  if (!throws) return null

  const edgeMap = new Map<string, StateEdge>()
  for (const e of data.edges) {
    edgeMap.set(`${e.source}:${e.label}`, e)
  }

  for (const node of data.nodes) {
    const result = traceFromNode(node.id, throws, edgeMap)
    if (result) return result.keys
  }
  return null
}

/**
 * Trace a siteswap notation through a pre-computed state graph and return
 * the list of state IDs visited (in order).
 * Returns null if the pattern cannot be traced in the given graph.
 */
export function findPatternStates(
  notation: string,
  data: StateGraphData,
): string[] | null {
  const throws = parseThrows(notation)
  if (!throws) return null

  const edgeMap = new Map<string, StateEdge>()
  for (const e of data.edges) {
    edgeMap.set(`${e.source}:${e.label}`, e)
  }

  for (const node of data.nodes) {
    const result = traceFromNode(node.id, throws, edgeMap)
    if (result) return result.states
  }
  return null
}
