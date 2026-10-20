import type { ReferenceKind, TrickGraph } from '../api/types'
import { trickLabel } from '../api/tricks'

export interface TrickGraphNode {
  id: string
  label: string
  owned: boolean
}

/** A drawable relation: arrows point the way a juggler progresses. */
export interface TrickGraphLink {
  id: string
  source: string
  target: string
  kind: ReferenceKind
  /** Related tricks have no direction. */
  directed: boolean
}

/**
 * The graph as drawn, keeping only the given kinds of relation (and the
 * tricks they connect). Arrows run from what comes first: from a
 * prerequisite to the trick it leads to, from a trick to its variations.
 * A related pair stored both ways is drawn once.
 */
export function layoutTrickGraph(
  graph: TrickGraph,
  kinds: ReadonlySet<ReferenceKind>,
): { nodes: TrickGraphNode[]; links: TrickGraphLink[] } {
  const links: TrickGraphLink[] = []
  const relatedPairs = new Set<string>()
  for (const e of graph.edges) {
    if (!kinds.has(e.kind)) continue
    if (e.kind === 'related') {
      const pair = [e.from, e.to].sort().join('|')
      if (relatedPairs.has(pair)) continue
      relatedPairs.add(pair)
      links.push({ id: e.id, source: e.from, target: e.to, kind: e.kind, directed: false })
    } else if (e.kind === 'prerequisite') {
      // Stored on the trick that needs it: from needs to.
      links.push({ id: e.id, source: e.to, target: e.from, kind: e.kind, directed: true })
    } else {
      links.push({ id: e.id, source: e.from, target: e.to, kind: e.kind, directed: true })
    }
  }
  const used = new Set(links.flatMap((l) => [l.source, l.target]))
  const nodes = graph.tricks
    .filter((t) => used.has(t.id))
    .map((t) => ({ id: t.id, label: trickLabel(t), owned: t.owned }))
  return { nodes, links }
}
