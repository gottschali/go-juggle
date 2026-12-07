import type { Simulation, SimulationNodeDatum } from 'd3-force'
import type { StateGraph } from '../model'
import type { StateEdge } from '../../lib/siteswapStateGraph'
import type { ForceConfig } from '../expert/ForceConfig'

// ── Renderer datums (moved here so force.ts can own the simulation) ──────────
export interface SimNode extends SimulationNodeDatum {
  id: string
}

export interface SimLink {
  source: SimNode | string
  target: SimNode | string
  /** The highest throw of the edge: what a single color is chosen by. */
  height: number
  /** Every distinct throw of a sync pair or multiplex edge, in the label's order: the colors it blends. */
  heights: number[]
  displayLabel: string
  isSelfLoop: boolean
  perpOffset: number
  edge: StateEdge
}

// ── Layout contract ──────────────────────────────────────────────────────────
export type Positions = Record<string, { x: number; y: number }>

export const LAYOUT_IDS = ['force', 'circle', 'concentric'] as const
export type LayoutId = (typeof LAYOUT_IDS)[number]

export interface LayoutCapabilities {
  interactive: boolean
  incremental: boolean // can accept node/edge additions live (P2)
  settleable: boolean // can produce frozen positions for the animator (P5)
}

export interface SizeOpts {
  width: number
  height: number
}

export interface ForceHandle {
  simulation: Simulation<SimNode, SimLink>
  nodes: SimNode[]
  onTick(cb: () => void): void
  reconcile(nodes: SimNode[], links: SimLink[], reheat?: number): void
  addNode(node: SimNode): void
  addEdge(link: SimLink): void
  settle(maxTicks?: number): Positions
  positions(): Positions
  setConfig(cfg: ForceConfig, reheat?: number): void
  stop(): void
}

export interface StaticLayout {
  id: Exclude<LayoutId, 'force'>
  kind: 'static'
  capabilities: LayoutCapabilities
  compute(graph: StateGraph, opts?: SizeOpts): Positions
}

export interface SimulationLayout {
  id: 'force'
  kind: 'simulation'
  capabilities: LayoutCapabilities
  create(nodes: SimNode[], links: SimLink[], opts: SizeOpts): ForceHandle
}

export type Layout = StaticLayout | SimulationLayout
