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
  /** Catches in one round of the pattern, holds (2) and gaps (0) left out. */
  catches_per_period?: number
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
  /** Generation stopped at the requested limit, so more patterns may exist. */
  truncated?: boolean
}

/**
 * What a streamed generation returns when it is done. The patterns themselves
 * arrived in the batches, so instead of repeating them the summary carries
 * `order`: the notations in the order the requested sorting puts them, for the
 * client to reorder what it already has.
 */
export interface GenerateSummary extends Omit<GenerateResult, 'siteswaps'> {
  siteswaps?: GeneratedSiteswap[]
  order?: string[]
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

// API response types are generated from the server's OpenAPI spec
// (apps/web/src/api/schema.ts, `make ts-types`) rather than hand-maintained,
// so a response-shape change fails the build instead of silently drifting.
type Schemas = components['schemas']

export type Trick = Schemas['TrickBody']
/** Tricks that share a pattern: their siteswaps are rotations of `pattern`. */
export type TrickGroup = Schemas['TrickGroupBody']
export type TrickInput = Omit<Schemas['TrickInput'], '$schema'>
export type TrickLink = Schemas['LinkBody']
export type LinkKind = TrickLink['kind']
export type TrickReference = Schemas['ReferenceBody']
export type ReferenceKind = TrickReference['kind']
export type TrickNote = Schemas['NoteBody']
export type TrickList = Schemas['ListBody']
export type ListVisibility = TrickList['visibility']
export type ListEntry = Schemas['ListEntryBody']
export type ReusedTrick = Schemas['ReusedTrickBody']
export type Tag = Schemas['TagBody']
export type TagAssignment = Schemas['TagAssignmentBody']
export type Trivia = Schemas['TriviaBody']
export type TriviaFields = Omit<Schemas['TriviaFieldsBody'], '$schema'>
export type User = Schemas['UserOutputBody']
export type PracticeSession = Schemas['PracticeSessionBody']
export type PracticeLog = Schemas['PracticeLogBody']
export type Goal = Schemas['GoalBody']
export type Project = Schemas['ProjectBody']
export type Settings = Omit<Schemas['SettingsBody'], '$schema'>
export type MetricStats = Schemas['MetricStatsBody']
export type SuggestedTrick = Schemas['SuggestedTrickBody']
export type StatsSummary = Schemas['StatsSummaryBody']
export type Activity = Schemas['ActivityBody']
export type DayActivity = Schemas['DayActivityBody']
export type AchievedGoal = Schemas['AchievedGoalBody']
export type Metric = 'catches' | 'duration'
export type GoalStat = 'best' | 'mean' | 'total'
export type Comparator = 'gte' | 'lte'
export type ImportPlan = Omit<Schemas['ImportPlanBody'], '$schema'>
export type ImportTrick = Schemas['ImportTrickBody']
export type ImportResult = Omit<Schemas['ImportResultBody'], '$schema'>
export type TrickGraph = Omit<Schemas['TrickGraphBody'], '$schema'>
export type TrickGraphEdge = Schemas['TrickGraphEdgeBody']
