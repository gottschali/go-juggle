/**
 * A pathway list's learning order (#407): items joined by "comes after"
 * edges into a DAG. Everything here is pure, so the list view, the graph
 * and their tests share it.
 */

export interface PathwayEdge {
  from: string
  to: string
}

/** What the pathway needs of a list item. */
export interface PathwayItem {
  id: string
  /** The list's own order, which breaks ties between unrelated items. */
  position: string
}

/** What a viewer's progress needs of a list item. */
export interface ProgressItem {
  id: string
  goals: { achieved: boolean }[]
}

const byPosition = (a: PathwayItem, b: PathwayItem) =>
  a.position < b.position ? -1 : a.position > b.position ? 1 : 0

/**
 * How hard an item is, where the path leaves a choice: lower goes first.
 * A trick's difficulty, say; none (null or undefined) goes after any.
 */
export type PathwayRank<T> = (item: T) => number | null | undefined

/** By rank, then the list's own order. */
function byRank<T extends PathwayItem>(rank?: PathwayRank<T>) {
  return (a: T, b: T) => {
    const ra = rank?.(a) ?? Number.POSITIVE_INFINITY
    const rb = rank?.(b) ?? Number.POSITIVE_INFINITY
    return ra === rb ? byPosition(a, b) : ra < rb ? -1 : 1
  }
}

/** The edges between items that are all in `ids`: an edge to an item not shown is dropped. */
export function edgesAmong(edges: PathwayEdge[], ids: Iterable<string>): PathwayEdge[] {
  const known = new Set(ids)
  return edges.filter((e) => known.has(e.from) && known.has(e.to))
}

/** The ids each item comes directly after. */
export function predecessors(edges: PathwayEdge[]): Map<string, string[]> {
  const map = new Map<string, string[]>()
  for (const e of edges) map.set(e.to, [...(map.get(e.to) ?? []), e.from])
  return map
}

/**
 * The items in a valid learning order: every item after the ones it comes
 * after, and otherwise the easiest first by `rank` when given, then the
 * list's own order (Kahn's algorithm, always taking the first ready item by
 * that order). Items caught in a cycle, which the server refuses, come last
 * rather than being lost.
 */
export function topologicalOrder<T extends PathwayItem>(
  items: T[],
  edges: PathwayEdge[],
  rank?: PathwayRank<T>,
): T[] {
  const order = byRank(rank)
  const live = edgesAmong(
    edges,
    items.map((i) => i.id),
  )
  const waiting = new Map(items.map((i) => [i.id, 0]))
  const next = new Map<string, string[]>()
  for (const e of live) {
    waiting.set(e.to, (waiting.get(e.to) ?? 0) + 1)
    next.set(e.from, [...(next.get(e.from) ?? []), e.to])
  }
  const byId = new Map(items.map((i) => [i.id, i]))
  const ready = items.filter((i) => waiting.get(i.id) === 0).sort(order)
  const out: T[] = []
  while (ready.length > 0) {
    const item = ready.shift() as T
    out.push(item)
    for (const id of next.get(item.id) ?? []) {
      const left = (waiting.get(id) ?? 0) - 1
      waiting.set(id, left)
      if (left === 0) {
        ready.push(byId.get(id) as T)
        ready.sort(order)
      }
    }
  }
  const placed = new Set(out.map((i) => i.id))
  return [...out, ...items.filter((i) => !placed.has(i.id)).sort(order)]
}

/**
 * Whether the viewer has done an item: it has goals and all are achieved,
 * or they ticked "I can do this".
 */
export function isDone(item: ProgressItem, ticked: ReadonlySet<string>): boolean {
  if (ticked.has(item.id)) return true
  return item.goals.length > 0 && item.goals.every((g) => g.achieved)
}

export type PathwayStatus = 'done' | 'next' | 'later'

/**
 * Where each item stands: done; next up (not done, everything before it
 * done); or later. Nothing is locked, this only says what to look at.
 */
export function pathwayStatus(
  items: ProgressItem[],
  edges: PathwayEdge[],
  ticked: ReadonlySet<string>,
): Map<string, PathwayStatus> {
  const done = new Set(items.filter((i) => isDone(i, ticked)).map((i) => i.id))
  const before = predecessors(
    edgesAmong(
      edges,
      items.map((i) => i.id),
    ),
  )
  return new Map(
    items.map((i) => [
      i.id,
      done.has(i.id)
        ? 'done'
        : (before.get(i.id) ?? []).every((p) => done.has(p))
          ? 'next'
          : 'later',
    ]),
  )
}

/** Whether following edges from `start` leads to `target` (an item reaches itself). */
export function reaches(edges: PathwayEdge[], start: string, target: string): boolean {
  const next = new Map<string, string[]>()
  for (const e of edges) next.set(e.from, [...(next.get(e.from) ?? []), e.to])
  const seen = new Set([start])
  const stack = [start]
  while (stack.length > 0) {
    const cur = stack.pop() as string
    if (cur === target) return true
    for (const n of next.get(cur) ?? []) {
      if (!seen.has(n)) {
        seen.add(n)
        stack.push(n)
      }
    }
  }
  return false
}

export interface PathwayLayout {
  /** Item ids per layer, top to bottom, each in left to right order. */
  layers: string[][]
  /** Each item's layer and its place in it. */
  place: Map<string, { layer: number; index: number }>
}

/**
 * A layered, top to bottom layout: an item sits one layer below the
 * deepest item it comes after, and each layer is ordered by the average
 * place of its neighbours in the adjacent layer (a few sweeps of the
 * barycenter heuristic), which untangles most small paths. The learning
 * order (by `rank`, then the list's order) seeds each layer's order, and
 * breaks the sweeps' ties: easier tricks to the left.
 */
export function layoutPathway<T extends PathwayItem>(
  items: T[],
  edges: PathwayEdge[],
  rank?: PathwayRank<T>,
): PathwayLayout {
  const ordered = topologicalOrder(items, edges, rank)
  const live = edgesAmong(
    edges,
    ordered.map((i) => i.id),
  )
  const before = predecessors(live)
  const after = new Map<string, string[]>()
  for (const e of live) after.set(e.from, [...(after.get(e.from) ?? []), e.to])

  const depth = new Map<string, number>()
  for (const item of ordered) {
    depth.set(
      item.id,
      Math.max(-1, ...(before.get(item.id) ?? []).map((p) => depth.get(p) ?? -1)) + 1,
    )
  }
  const layers: string[][] = []
  for (const item of ordered) {
    const d = depth.get(item.id) as number
    ;(layers[d] ??= []).push(item.id)
  }
  const placeOf = () => {
    const place = new Map<string, number>()
    for (const layer of layers) layer.forEach((id, i) => place.set(id, i))
    return place
  }
  const sweep = (layer: string[], links: Map<string, string[]>) => {
    const place = placeOf()
    const score = new Map(
      layer.map((id, i) => {
        const near = (links.get(id) ?? []).map((n) => place.get(n)).filter((p) => p !== undefined)
        return [id, near.length > 0 ? near.reduce((a, b) => a + b, 0) / near.length : i]
      }),
    )
    // Stable: ties keep the list's order.
    layer.sort((a, b) => (score.get(a) as number) - (score.get(b) as number))
  }
  for (let round = 0; round < 4; round++) {
    for (let d = 1; d < layers.length; d++) sweep(layers[d], before)
    for (let d = layers.length - 2; d >= 0; d--) sweep(layers[d], after)
  }
  const place = new Map<string, { layer: number; index: number }>()
  layers.forEach((layer, l) => layer.forEach((id, i) => place.set(id, { layer: l, index: i })))
  return { layers, place }
}

/**
 * The items near `center` in a path: itself, what leads to it up to
 * `before` steps back, and what it unlocks up to `after` steps on. A large
 * path is shown this way, a readable piece at a time.
 */
export function neighborhood(
  edges: PathwayEdge[],
  center: string,
  before = 2,
  after = 1,
): Set<string> {
  const near = new Set([center])
  const walk = (start: string, steps: number, next: (id: string) => string[]) => {
    let frontier = [start]
    for (let i = 0; i < steps && frontier.length > 0; i++) {
      frontier = frontier.flatMap(next).filter((id) => !near.has(id))
      for (const id of frontier) near.add(id)
    }
  }
  walk(center, before, (id) => edges.filter((e) => e.to === id).map((e) => e.from))
  walk(center, after, (id) => edges.filter((e) => e.from === id).map((e) => e.to))
  return near
}
