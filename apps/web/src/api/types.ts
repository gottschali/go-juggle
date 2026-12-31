import type { components } from './schema'

export interface SiteswapInfo {
  notation: string
  name?: string
  /** An async passing pattern's juggler rows, A first: 3B 3 3 over 3A 3 3 for <3p33|3p33>. */
  rows?: string[][]
  valid: boolean
  error?: string
  /** The kind of notation: multiplex, sync, passing, polyrhythm. */
  flags?: Schemas['Flags']
  props?: number
  jugglers?: number
  period?: number
  max_height?: number
  is_prime?: boolean
  is_excited?: boolean
  is_single_orbit?: boolean
  is_scramble?: boolean
  normalized?: string
  /** Written in its canonical form, however spelled: ({444},{66}) is ({4,4,4},{6,6}). */
  is_normalized?: boolean
  states?: string[]
  composition?: string[]
  /** The cycles of the landing permutation, one notation each (531: 51, 3). */
  site_orbits?: string[]
  /** Beats until the pattern and its hands are back where they started. */
  span?: number
  /** Beats until every prop is back in the slot it started in, hand included. */
  full_period?: number
  difficulty?: number
  multiplex?: number
  /** A polyrhythm's rhythm, reduced and faster hand first: 3:2 for ({4,4,4},{6,6}). */
  polyrhythm?: Schemas['Polyrhythm']
  /** A polyrhythm in sync notation, on a grid of pairs fine enough for both hands. */
  sync_notation?: string
  /** A sync pattern that is a polyrhythm, written as one: ({4,4,4},{6,6}). */
  polyrhythm_notation?: string
  /** Catches in one round of the pattern, holds (2) and gaps (0) left out. */
  catches_per_period?: number
  /** How fast the pattern runs, for converting between a duration and a catch count. */
  catches_per_minute?: number
  inverse?: string
  /** Each throw t of a b prop pattern as 2b-t, read backwards: 633 for 552 (2b/m-t for a multiplex). */
  dual?: Schemas['Siteswap']['dual']
  /** Juggled four handed, an odd-period pattern's passes and selves: pss for 966. */
  passing_interface?: string
  /** The same, two jugglers taking turns, in Prechac notation: 4.5p 3 3 for 966. */
  prechac?: string
  /** What two jugglers taking turns call its throws, in Prechac order: double pass, self, self. */
  prechac_words?: string[]
  /**
   * Typed in Prechac notation, the siteswap that writes it too: the vanilla
   * one its jugglers take turns at (966 for 4.5p 3 3), or the passing one.
   * None when the jugglers throw a fraction of a beat apart.
   */
  as_siteswap?: string
  direct_starts?: Schemas['Siteswap']['direct_starts']
  slides?: Schemas['Siteswap']['slides']
  unsprung?: Schemas['Siteswap']['unsprung']
  entry?: string
  exit?: string
  /**
   * The pattern beat by beat, a row per juggler: each beat juggled, so a sync
   * pair is followed by a rest beat and an asterisk is spelled out.
   */
  beats?: BeatToken[][]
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

/**
 * A pattern's throws over some beats, every one with the prop and the site
 * orbit it belongs to: what the ladder diagrams are drawn from.
 */
export type Ladder = Omit<Schemas['Ladder'], '$schema'>
/** One throw of one prop: when, from which hand to which, how high, which prop and orbit. */
export type LadderThrow = Schemas['Flight']

/** The patterns a transformation (re-time, slide) makes of one. */
export type TransformResult = Omit<Schemas['TransformResult'], '$schema'>

/** A symmetric passing pattern in Prechac notation and as a siteswap. */
export type PrechacResult = Omit<Schemas['PrechacResult'], '$schema'>
export type RearrangeResult = Omit<Schemas['RearrangeResult'], '$schema'>

/** One beat of a pattern, as the reel, the metronome and the card builder read it. */
export type BeatToken = Schemas['BeatToken']
export type Trick = Schemas['TrickBody']
export type CommunityCatalog = Schemas['CommunityCatalogBody']
/** A community trick with whether the viewer has it in their library. */
export type CommunityCatalogItem = Omit<Schemas['CommunityCatalogItem'], '$schema'>
export type TrickLibraryEntry = Schemas['TrickLibraryBody']
/** How a trick is animated: any of the animator's settings, the rest at their defaults. */
export type TrickAnimation = Schemas['TrickAnimation']
/** What a trick's siteswap is like, from the server's siteswap catalog. */
export type TrickPattern = Schemas['TrickPattern']
/** What a practice session's suggestions keep to; lib/trickConstraints.ts reads it. */
export type TrickConstraints = Schemas['TrickConstraints']
/** Tricks that share a pattern: their siteswaps are rotations of `pattern`. */
export type TrickGroup = Schemas['TrickGroupBody']
export type PublicationPreview = Schemas['PublicationPreviewBody']
export type CommunityMergePreview = Schemas['CommunityMergePreviewBody']
export type TrickInput = Omit<Schemas['TrickInput'], '$schema'>
export type TrickLink = Schemas['LinkBody']
export type LinkKind = TrickLink['kind']
export type TrickReference = Schemas['ReferenceBody']
export type ReferenceKind = TrickReference['kind']
export type TrickNote = Schemas['NoteBody']
export type TrickList = Schemas['ListBody']
export type ListVisibility = TrickList['visibility']
export type ListEntry = Schemas['ListEntryBody']
export type ListMode = TrickList['mode']
export type ListPathway = Schemas['PathwayBody']
export type ReusedTrick = Schemas['ReusedTrickBody']
/** A pattern to put on a list, with the name of the trick it should go in as. */
export type PatternInput = Schemas['PatternBody']
/** What putting one pasted pattern on a list did, or a dry run says it would do. */
export type PatternLineResult = Schemas['PatternLineBody']
export type PatternOutcome = PatternLineResult['outcome']
export type Tag = Schemas['TagBody']
export type TagAssignment = Schemas['TagAssignmentBody']
export type Trivia = Schemas['TriviaBody']
export type TriviaFields = Omit<Schemas['TriviaFieldsBody'], '$schema'>
export type User = Schemas['UserOutputBody']
export type Passkey = Schemas['PasskeyBody']
export type PasskeyList = Schemas['PasskeyListBody']
export type PracticeSession = Schemas['PracticeSessionBody']
export type PracticeLog = Schemas['PracticeLogBody']
export type Goal = Schemas['GoalBody']
export type Settings = Omit<Schemas['SettingsBody'], '$schema'>
export type GameRecords = Omit<Schemas['GameRecordsBody'], '$schema'>
export type MetricStats = Schemas['MetricStatsBody']
/** The rate that converts between a duration and a catch count for one trick, and where it comes from. */
export type TrickRate = Schemas['TrickRateBody']
export type RateSource = TrickRate['source']
export type PatternRecord = Schemas['PatternRecordBody']
/** A trick's pattern siblings: the user's other tricks for the same throw sequence, and the record over all of them. */
export type PatternStats = Schemas['PatternStatsBody']
export type SuggestedTrick = Schemas['SuggestedTrickBody']
export type StatsSummary = Schemas['StatsSummaryBody']
export type PracticeFilter = Schemas['PracticeFilter']
export type Activity = Schemas['ActivityBody']
export type DayActivity = Schemas['DayActivityBody']
export type AchievedGoal = Schemas['AchievedGoalBody']
export type Metric = 'catches' | 'duration'
export type GoalStat = 'best' | 'mean' | 'total'
export type Comparator = 'gte' | 'lte'

// Practice plans, criteria, and spaced repetition.
/** What counts as having practiced a trick: the four columns a criterion and a plan entry's override share. */
export type Bar = Schemas['BarBody']
export type CriterionStat = Bar['stat']
/** A trick's baseline bar: the recurring one the review grade is read against. */
export type Criterion = Schemas['CriterionBody']
/** What the bar on a trick would be, read from the user's own logs and never stored until they accept it. */
export type CriterionSuggestion = Omit<Schemas['CriterionSuggestionBody'], '$schema'>
/** A session that has not started: a scheduled day's plan, or the undated "Up next" queue. */
export type Plan = Schemas['PlanBody']
/** Where a plan stands with the watch: sent, fetched, changed since. */
export type PlanWatch = Schemas['PlanWatchBody']
/** A paired watch or another app. */
export type Device = Schemas['DeviceBody']
export type WaitingDevice = Schemas['WaitingDeviceBody']
/** What importing a recorded session did. */
export type RecordingResult = Schemas['RecordingResultBody']
/** Recorded runs of one session that say the same about their unknown trick. */
export type UnsortedRuns = Schemas['UnsortedRunsBody']
export type PlanEntry = Schemas['PlanEntryBody']
export type PlanEntryKind = PlanEntry['kind']
/** A trick entry's pyramid: the expert settings it keeps, the rest defaults (lib/pyramid). */
export type PyramidSettings = Schemas['PyramidSettings']
/** One pyramid practised in a session: its rows, base first, and every attempt at them. */
export type PyramidRun = Schemas['PyramidRunBody']
/** A reusable plan, stamped out into one when it is run. */
export type PracticeTemplate = Schemas['TemplateBody']
export type TemplateEntry = Schemas['TemplateEntryBody']
export type ReviewSchedule = Schemas['ReviewScheduleBody']
export type ReviewEvent = Schemas['ReviewEventBody']
export type ReviewGrade = ReviewEvent['grade']
export type Review = Omit<Schemas['ReviewBody'], 'history'> & { history: ReviewEvent[] }
/** A trick whose review has come around. */
export type DueTrick = Schemas['DueTrickBody']
export type DueCount = Schemas['DueCountBody']
export type ImportPlan = Omit<Schemas['ImportPlanBody'], '$schema'>
export type ImportTrick = Schemas['ImportTrickBody']
export type ImportResult = Omit<Schemas['ImportResultBody'], '$schema'>
export type TrickGraph = Omit<Schemas['TrickGraphBody'], '$schema'>
