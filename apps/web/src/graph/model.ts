// Engine-agnostic graph + overlay contract.
// Shared schema for every graph renderer (d3-force interactive, server SVG, future
// canvas animator). No React/DOM/d3/siteswap knowledge lives here.

/** A graph node. `id` is stable and is the linchpin for diffing, highlight, and walks. */
export interface StateNode<NMeta = unknown> {
  id: string
  /** Display label. Optional: when absent, renderers fall back to `id`. */
  label?: string
  meta?: NMeta
}

/** A directed graph edge with a stable `id`. */
export interface StateEdge<EMeta = unknown> {
  id: string
  source: string
  target: string
  /** Display label (e.g. a throw-height character, or "[42]" for multiplex). */
  label?: string
  meta?: EMeta
}

export interface StateGraph<NMeta = unknown, EMeta = unknown> {
  nodes: StateNode<NMeta>[]
  edges: StateEdge<EMeta>[]
}

/**
 * Overlay metadata applied on top of a `StateGraph` without mutating it.
 * Every renderer applies these the same way. P0 wires only `highlightPath`.
 */
export interface GraphOverlay {
  activeNodeId?: string
  highlightPath?: { nodeIds: string[]; edgeIds: string[] }
  traversedEdgeIds?: string[]
  nodeClass?: (id: string) => string | undefined
  edgeClass?: (id: string) => string | undefined
}
