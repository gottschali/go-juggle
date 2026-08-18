import type { components } from './schema'

export interface SiteswapInfo {
  notation: string
  name?: string
  valid: boolean
  error?: string
  props?: number
  jugglers?: number
  period?: number
  max_height?: number
  is_prime?: boolean
  is_excited?: boolean
  is_single_orbit?: boolean
  is_scramble?: boolean
  normalized?: string
  states?: string[]
  composition?: string[]
  orbits?: string[]
  difficulty?: number
  multiplex?: number
  inverse?: string
  entry?: string
  exit?: string
}

export interface DiagramResult {
  diagram: string
  props: number
  height: number
}

export type DiagramSymbol = 'loop' | 'throw' | 'up' | 'down' | 'dot' | 'empty'
export type DiagramLink = 'none' | 'left' | 'right'

export interface DiagramCell {
  row: number
  col: number
  symbol: DiagramSymbol
  throw?: string
  link: DiagramLink
}

export interface DiagramState {
  id: string
  label: string
  props: number
  bits: boolean[]
}

export interface DiagramGrid {
  props: number
  height: number
  states: DiagramState[]
  cells: DiagramCell[][]
}

export interface CellRef {
  row: number
  col: number
}

export interface DiagramPath {
  notation: string
  props: number
  prime: boolean
  cells: CellRef[]
  throws: string[]
  states: string[]
}

// The /generate endpoint dumps the same full siteswap.Siteswap struct as
// /info, just under a different response envelope - so this is SiteswapInfo
// in all but name.
export type GeneratedSiteswap = SiteswapInfo

export interface GenerateResult {
  count: number
  siteswaps: GeneratedSiteswap[]
  exclude_heights?: string
  reason?: string
}

// Mirrors pkg/siteswap/graph.go - used when consuming the /api/v1/graph JSON endpoint.
export interface GraphNode {
  id: string
  label: string
  props: number
}

export interface GraphEdge {
  from: string
  to: string
  throws: string[]
  label: string
}

export interface GraphJSON {
  nodes: GraphNode[]
  edges: GraphEdge[]
}

// Trick, Tag, and User are generated from the server's OpenAPI spec
// (frontend/src/api/schema.ts, `pnpm run gen:api-types`) rather than
// hand-maintained, so a response-shape change fails the build instead of
// silently drifting.
export type Trick = components['schemas']['TrickBody']
export type Tag = components['schemas']['TagBody']
export type User = components['schemas']['UserOutputBody']
export type PracticeSession = components['schemas']['PracticeSessionBody']
export type PracticeLog = components['schemas']['PracticeLogBody']
export type Goal = components['schemas']['GoalBody']
export type MetricStats = components['schemas']['MetricStatsBody']
export type SuggestedTrick = components['schemas']['SuggestedTrickBody']
export type Metric = 'catches' | 'duration' | 'qualify'
export type GoalStat = 'best' | 'mean' | 'consistency' | 'total'
export type Comparator = 'gte' | 'lte'

