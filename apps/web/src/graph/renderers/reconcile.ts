import type { StateGraphData } from '../../lib/siteswapStateGraph'
import { throwToChar } from '../../lib/siteswapNotation'
import type { SimLink, SimNode } from '../layouts/types'

const BIDIRECTIONAL_CURVE = 30
const JITTER = 15

export function buildLinks(graph: StateGraphData): SimLink[] {
  const pairSet = new Set(graph.edges.map((e) => `${e.source}>${e.target}`))
  return graph.edges.map((e) => {
    const height = e.meta!.height
    const isSelfLoop = e.meta!.isSelfLoop
    const displayLabel = e.label ?? throwToChar(height)
    const perpOffset = isSelfLoop
      ? 0
      : pairSet.has(`${e.target}>${e.source}`)
        ? BIDIRECTIONAL_CURVE
        : 0
    return {
      source: e.source,
      target: e.target,
      height,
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
