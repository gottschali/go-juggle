import type { StateGraphData } from '../../lib/siteswapStateGraph'
import { labelHeights, throwToChar } from '../../lib/siteswapNotation'
import type { SimLink, SimNode } from '../layouts/types'

const BIDIRECTIONAL_CURVE = 30
const JITTER = 15

/** How far apart parallel edges (the same two states, the same way) are drawn. */
const PARALLEL_SPACING = 28

/**
 * One SimLink per edge. Edges that would draw on top of each other are
 * moved apart through `perpOffset`: those running both ways between two
 * states curve to opposite sides, several the same way (a sync graph joins
 * two states by throws that differ only in their hands) fan out, and a
 * state's self loops each take a slot around it.
 */
export function buildLinks(graph: StateGraphData): SimLink[] {
  const pairSet = new Set(graph.edges.map((e) => `${e.source}>${e.target}`))
  const parallel = new Map<string, number>()
  for (const e of graph.edges) {
    const key = `${e.source}>${e.target}`
    parallel.set(key, (parallel.get(key) ?? 0) + 1)
  }
  const seen = new Map<string, number>()
  return graph.edges.map((e) => {
    const height = e.meta!.height
    const isSelfLoop = e.meta!.isSelfLoop
    const displayLabel = e.label ?? throwToChar(height)
    const key = `${e.source}>${e.target}`
    const index = seen.get(key) ?? 0
    seen.set(key, index + 1)
    const base = !isSelfLoop && pairSet.has(`${e.target}>${e.source}`) ? BIDIRECTIONAL_CURVE : 0
    const spread = (index - ((parallel.get(key) ?? 1) - 1) / 2) * PARALLEL_SPACING
    // A loop's offset is its slot; a line's is how far it bows.
    const perpOffset = isSelfLoop ? index : base + spread
    return {
      source: e.source,
      target: e.target,
      height,
      heights: [...new Set(labelHeights(displayLabel) ?? [height])],
      displayLabel,
      isSelfLoop,
      perpOffset,
      edge: e,
    }
  })
}

function jitter(): number {
  return (Math.random() - 0.5) * 2 * JITTER
}

/**
 * Diff the next graph against the previous SimNode array.
 * - survivors reuse the same object (keep x/y/vx/vy)
 * - new nodes seed near an anchor (explicit, else first incoming-edge source, else centroid) + jitter
 * - new nodes with no positioned reference get no coordinates (d3 initializes them)
 * - removed nodes drop out
 */
export function reconcileNodes(
  prev: SimNode[],
  graph: StateGraphData,
  anchorOf?: (id: string) => string | undefined,
): SimNode[] {
  const prevById = new Map(prev.map((n) => [n.id, n]))
  const positioned = prev.filter((n) => n.x != null && n.y != null)
  const cx = positioned.length
    ? positioned.reduce((s, n) => s + (n.x ?? 0), 0) / positioned.length
    : null
  const cy = positioned.length
    ? positioned.reduce((s, n) => s + (n.y ?? 0), 0) / positioned.length
    : null

  const incomingSource = (id: string): string | undefined =>
    graph.edges.find((e) => e.target === id && e.source !== id)?.source

  return graph.nodes.map((node) => {
    const existing = prevById.get(node.id)
    if (existing) return existing
    const anchorId = anchorOf?.(node.id) ?? incomingSource(node.id)
    const anchor = anchorId ? prevById.get(anchorId) : undefined
    if (anchor && anchor.x != null && anchor.y != null) {
      return { id: node.id, x: anchor.x + jitter(), y: anchor.y + jitter() }
    }
    if (cx != null && cy != null) {
      return { id: node.id, x: cx + jitter(), y: cy + jitter() }
    }
    return { id: node.id }
  })
}
