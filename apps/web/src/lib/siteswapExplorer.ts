// Pure logic for the Siteswap Explorer miniapp.
// No React/DOM dependencies so everything here is unit-testable.
//
// The explorer treats vanilla siteswap patterns as nodes of a graph. Edges are
// applications of the literal "site swap" transformation: pick two sites and
// exchange where the two throws land, which yields a new valid pattern.
// Repeating a pattern k times ("extend") is the second transformation; it
// changes the period without changing the juggled pattern. Both operations are
// reversible, so the pattern graph is undirected.

import { formatThrows } from './siteswapNotation'

/** Highest throw representable in vanilla notation (z = 35). */
export const MAX_THROW_HEIGHT = 35

/** Stable identity for a throws sequence, used as graph node key. */
export function idOf(throws: number[]): string {
  return throws.join(',')
}

// ---------------------------------------------------------------------------
// Basic siteswap properties
// ---------------------------------------------------------------------------

/** Landing permutation: beat i's throw lands on beat (i + t[i]) mod period. */
export function landingPermutation(throws: number[]): number[] {
  return throws.map((height, i) => (i + height) % throws.length)
}

/** A sequence is a valid siteswap iff its landing map is a permutation. */
export function isValidVanilla(throws: number[]): boolean {
  if (throws.length === 0) return false
  const seen = new Array<boolean>(throws.length).fill(false)
  for (const p of landingPermutation(throws)) {
    if (seen[p]) return false
    seen[p] = true
  }
  return true
}

/** What is wrong with a throw sequence that is not a siteswap, as beats of the period. */
export interface ArcProblems {
  /** Throws that land on the same beat as another. */
  arcs: number[]
  /** Beats nothing lands on, though a throw is due from them. */
  empty: number[]
}

/**
 * Where a sequence stops being a siteswap: the throws that land together and
 * the beats left with nothing to throw (776: the 7 and the 6 both land on
 * beat 2, and nothing lands on beat 0). Both empty for a valid siteswap.
 */
export function cycleProblems(throws: number[]): ArcProblems {
  const landing = landingPermutation(throws)
  const counts = new Array<number>(throws.length).fill(0)
  for (const site of landing) counts[site]++
  return {
    arcs: landing.flatMap((site, beat) => (counts[site] > 1 ? [beat] : [])),
    empty: counts.flatMap((count, site) => (count === 0 ? [site] : [])),
  }
}

/** Average of the throws; an integer for valid patterns. */
export function ballCount(throws: number[]): number {
  return throws.reduce((sum, height) => sum + height, 0) / throws.length
}

export interface OrbitInfo {
  /** Cycles of the landing permutation, each a list of beat indices. */
  orbits: number[][]
  /** Index into `orbits` for every beat. */
  beatOrbit: number[]
}

/** Decomposes the landing permutation into its cycles (ball orbits). */
export function orbitsOf(throws: number[]): OrbitInfo {
  const perm = landingPermutation(throws)
  const n = throws.length
  const seen = new Array<boolean>(n).fill(false)
  const orbits: number[][] = []
  const beatOrbit = new Array<number>(n).fill(-1)
  for (let start = 0; start < n; start++) {
    if (seen[start]) continue
    const cycle: number[] = []
    let beat = start
    while (!seen[beat]) {
      seen[beat] = true
      beatOrbit[beat] = orbits.length
      cycle.push(beat)
      beat = perm[beat]
    }
    orbits.push(cycle)
  }
  return { orbits, beatOrbit }
}

/** Lexicographic comparison of two equal-length throw sequences. */
export function compareThrows(a: number[], b: number[]): number {
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i] - b[i]
  }
  return 0
}

/**
 * Canonical rotation: the lexicographically largest rotation, matching the
 * usual convention of writing patterns starting at the highest throw ("531").
 */
export function canonicalRotation(throws: number[]): number[] {
  let best = throws
  for (let r = 1; r < throws.length; r++) {
    const rotated = throws.slice(r).concat(throws.slice(0, r))
    if (compareThrows(rotated, best) > 0) best = rotated
  }
  return best.slice()
}

// ---------------------------------------------------------------------------
// Transformations: swap landing sites, extend by repetition
// ---------------------------------------------------------------------------

/** Cyclic distance from site `from` forward to site `to`. */
export function siteDistance(period: number, from: number, to: number): number {
  return (((to - from) % period) + period) % period
}

/**
 * A swap sends the throw at `from` to where `to`'s throw landed and vice
 * versa. It is possible when `from`'s throw is high enough to reach forward to
 * `to` (otherwise the new height at `to` would be negative) and the resulting
 * heights stay representable in vanilla notation.
 */
export function canSwapSites(throws: number[], from: number, to: number): boolean {
  if (from === to) return false
  const d = siteDistance(throws.length, from, to)
  return throws[from] >= d && throws[to] + d <= MAX_THROW_HEIGHT
}

/** Applies the landing-site swap. Assumes `canSwapSites` holds. */
export function swapSites(throws: number[], from: number, to: number): number[] {
  const d = siteDistance(throws.length, from, to)
  const result = throws.slice()
  result[from] = throws[to] + d
  result[to] = throws[from] - d
  return result
}

/** Repeats the pattern k times, multiplying the period. */
export function repeatPattern(throws: number[], k: number): number[] {
  const result: number[] = []
  for (let r = 0; r < k; r++) result.push(...throws)
  return result
}

// ---------------------------------------------------------------------------
// Enumeration
// ---------------------------------------------------------------------------

/**
 * All valid patterns with the given ball count and exact period, one canonical
 * representative per rotation class. Recursion distributes the total height
 * sum over the sites, so complexity grows like C(balls*period + period - 1,
 * period - 1); callers should guard with `enumerationSize`.
 */
export function enumeratePatterns(balls: number, period: number): number[][] {
  const total = balls * period
  const found = new Map<string, number[]>()
  const current = new Array<number>(period)
  const recurse = (site: number, remaining: number) => {
    if (site === period - 1) {
      if (remaining > MAX_THROW_HEIGHT) return
      current[site] = remaining
      if (isValidVanilla(current)) {
        const canon = canonicalRotation(current)
        found.set(idOf(canon), canon)
      }
      return
    }
    const cap = Math.min(remaining, MAX_THROW_HEIGHT)
    for (let height = 0; height <= cap; height++) {
      current[site] = height
      recurse(site + 1, remaining - height)
    }
  }
  recurse(0, total)
  return [...found.values()]
}

/** Upper bound on the work `enumeratePatterns` does, for guarding. */
export function enumerationSize(balls: number, period: number): number {
  // C(balls*period + period - 1, period - 1) compositions of the height sum.
  let result = 1
  const n = balls * period + period - 1
  const k = period - 1
  for (let i = 0; i < k; i++) result = (result * (n - i)) / (i + 1)
  return result
}

// ---------------------------------------------------------------------------
// Derivation: find a swap path between two patterns of equal period
// ---------------------------------------------------------------------------

/** Safety cap on BFS nodes when searching for a swap path. */
const SEARCH_LIMIT = 200_000

/**
 * Breadth-first search over canonical patterns connected by single swaps.
 * Returns the shortest path from `start` to `target` (both canonical, equal
 * period and ball count), or null if none is found within the search limit.
 */
export function swapPath(start: number[], target: number[]): number[][] | null {
  const startId = idOf(start)
  const targetId = idOf(target)
  if (startId === targetId) return [start]
  const previous = new Map<string, string | null>([[startId, null]])
  const throwsById = new Map<string, number[]>([[startId, start]])
  const queue: number[][] = [start]
  let head = 0
  while (head < queue.length && previous.size < SEARCH_LIMIT) {
    const node = queue[head++]
    const n = node.length
    for (let from = 0; from < n; from++) {
      for (let to = 0; to < n; to++) {
        if (!canSwapSites(node, from, to)) continue
        const next = canonicalRotation(swapSites(node, from, to))
        const nextId = idOf(next)
        if (previous.has(nextId)) continue
        previous.set(nextId, idOf(node))
        throwsById.set(nextId, next)
        if (nextId === targetId) {
          const path: number[][] = []
          let cursor: string | null = nextId
          while (cursor !== null) {
            path.push(throwsById.get(cursor)!)
            cursor = previous.get(cursor)!
          }
          return path.reverse()
        }
        queue.push(next)
      }
    }
  }
  return null
}

export interface SwapOp {
  from: number
  to: number
}

/**
 * Finds a single swap turning canonical `a` into canonical `b`. Prefers a swap
 * whose raw result equals `b` exactly; falls back to one equal up to rotation.
 */
export function findSwapBetween(a: number[], b: number[]): SwapOp | null {
  let fallback: SwapOp | null = null
  const n = a.length
  for (let from = 0; from < n; from++) {
    for (let to = 0; to < n; to++) {
      if (!canSwapSites(a, from, to)) continue
      const result = swapSites(a, from, to)
      if (compareThrows(result, b) === 0) return { from, to }
      if (!fallback && idOf(canonicalRotation(result)) === idOf(b)) {
        fallback = { from, to }
      }
    }
  }
  return fallback
}

export type DeriveStep =
  | { type: 'repeat'; k: number; before: number[]; after: number[] }
  | { type: 'swap'; from: number; to: number; before: number[]; after: number[] }

export interface DeriveResult {
  steps?: DeriveStep[]
  error?: string
}

/**
 * Derives `target` from `root` as a sequence of repeat/swap steps: first
 * repeat the root to match the target's period, then follow the shortest
 * swap path. Both inputs may be non-canonical.
 */
export function deriveSteps(target: number[], root: number[]): DeriveResult {
  const goal = canonicalRotation(target)
  if (!isValidVanilla(goal)) {
    return { error: `${formatThrows(goal)} is not a valid siteswap` }
  }
  const balls = ballCount(root)
  if (Math.abs(ballCount(goal) - balls) > 1e-9) {
    return {
      error: `${formatThrows(goal)} has ${ballCount(goal)} balls; the start pattern has ${balls}`,
    }
  }
  const period = goal.length
  if (period % root.length !== 0) {
    return {
      error: `period ${period} is not a multiple of the start period ${root.length}`,
    }
  }
  const steps: DeriveStep[] = []
  let current = canonicalRotation(root)
  if (period !== root.length) {
    const k = period / root.length
    const extended = canonicalRotation(repeatPattern(current, k))
    steps.push({ type: 'repeat', k, before: current, after: extended })
    current = extended
  }
  const path = swapPath(current, goal)
  if (!path) return { error: 'no swap path found' }
  for (let i = 0; i + 1 < path.length; i++) {
    const op = findSwapBetween(path[i], path[i + 1])
    if (!op) return { error: 'no swap path found' }
    steps.push({
      type: 'swap',
      from: op.from,
      to: op.to,
      before: path[i],
      after: path[i + 1],
    })
  }
  return { steps }
}

// ---------------------------------------------------------------------------
// Pattern graph
// ---------------------------------------------------------------------------

export interface PatternNode {
  id: string
  throws: number[]
  period: number
}

export type PatternEdgeKind = 'swap' | 'repeat'

/**
 * An undirected edge between two patterns. Every transformation has an inverse
 * (a swap undoes itself, a repeat is undone by collapsing), so each connected
 * pair is stored once with `a < b` by node id.
 */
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

export function makeNode(canonicalThrows: number[]): PatternNode {
  return {
    id: idOf(canonicalThrows),
    throws: canonicalThrows,
    period: canonicalThrows.length,
  }
}

export function edgeId(a: string, b: string, kind: PatternEdgeKind): string {
  const [lo, hi] = a < b ? [a, b] : [b, a]
  return `${lo}|${hi}|${kind}`
}

/** Adds a node if missing; returns the (possibly unchanged) node map. */
export function withNode(
  nodes: Record<string, PatternNode>,
  canonicalThrows: number[],
): Record<string, PatternNode> {
  const id = idOf(canonicalThrows)
  if (nodes[id]) return nodes
  return { ...nodes, [id]: makeNode(canonicalThrows) }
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

/** Practical ceiling for the fill operation. */
export const FILL_PERIOD_CAP = 6
/** Skip enumerating a period when the search space exceeds this. */
export const FILL_WORK_LIMIT = 400_000

export interface FillResult {
  graph: PatternGraph
  /** Periods skipped because their search space was too large. */
  skippedPeriods: number[]
  /** Highest period that was filled. */
  cap: number
}

/**
 * Completes the graph: enumerates every pattern with the root's ball count for
 * periods that are multiples of the root period (up to the cap), then connects
 * all swap and repeat neighbours. Periods already present in `graph` extend
 * the cap so a manually reached period gets fully populated.
 */
export function fillGraph(graph: PatternGraph, root: number[]): FillResult {
  const balls = Math.round(ballCount(root))
  const rootPeriod = root.length
  const presentPeriods = Object.values(graph.nodes).map((n) => n.period)
  const cap = Math.min(Math.max(...presentPeriods, rootPeriod), FILL_PERIOD_CAP)

  let nodes = graph.nodes
  const skippedPeriods: number[] = []
  for (let period = rootPeriod; period <= cap; period++) {
    if (period % rootPeriod !== 0) continue
    if (enumerationSize(balls, period) > FILL_WORK_LIMIT) {
      skippedPeriods.push(period)
      continue
    }
    for (const pattern of enumeratePatterns(balls, period)) {
      nodes = withNode(nodes, pattern)
    }
  }

  let edges = graph.edges
  for (const node of Object.values(nodes)) {
    const throws = node.throws
    const n = throws.length
    for (let from = 0; from < n; from++) {
      for (let to = 0; to < n; to++) {
        if (!canSwapSites(throws, from, to)) continue
        const neighbourId = idOf(canonicalRotation(swapSites(throws, from, to)))
        if (nodes[neighbourId]) edges = withEdge(edges, node.id, neighbourId, 'swap')
      }
    }
    for (let k = 2; node.period * k <= cap; k++) {
      const repeatedId = idOf(canonicalRotation(repeatPattern(throws, k)))
      if (nodes[repeatedId]) edges = withEdge(edges, node.id, repeatedId, 'repeat')
    }
  }

  return { graph: { nodes, edges }, skippedPeriods, cap }
}
