import { queryOptions } from '@tanstack/react-query'
import type {
  DiagramGrid,
  DiagramPath,
  DiagramResult,
  GeneratedSiteswap,
  GenerateResult,
  GenerateSummary,
  Ladder,
  PrechacResult,
  RearrangeResult,
  SiteswapInfo,
  TransformResult,
} from './types'
import { makeEdgeId, type StateGraphData } from '../lib/siteswapStateGraph'
import { throwToChar } from '../lib/siteswapNotation'
import { callGo, streamGo, type GoStream } from '@gojuggle/siteswap-core'

// These fetchers run the siteswap library locally via WebAssembly. They keep
// their previous names and signatures from the HTTP API days; the responses
// are identical because the WASM module wraps the same Go service layer.

export const fetchSiteswapInfo = async (pattern: string): Promise<SiteswapInfo> =>
  callGo((api) => api.info(pattern))

export const fetchDiagram = async (props: number, height: number): Promise<DiagramResult> =>
  callGo((api) => api.diagram(props.toString(), height.toString()))

export const fetchDiagramGrid = async (props: number, height: number): Promise<DiagramGrid> =>
  callGo((api) => api.diagramGrid(props.toString(), height.toString()))

export const fetchDiagramPath = async (pattern: string, height: number): Promise<DiagramPath> =>
  callGo((api) => api.diagramPath(pattern, height.toString()))

/**
 * How long a ladder runs: a number of periods, a span (one round of the hands:
 * the period, twice that when an odd one swaps them), the full period, or an
 * exact count of beats.
 */
export type LadderRepeat = number | 'period' | 'span' | 'full' | { beats: number }

const ladderArgs = (repeat: LadderRepeat): [string, string] =>
  typeof repeat === 'object' ? ['period', String(repeat.beats)] : [String(repeat), '0']

/** The pattern on the beats of a rhythm, 3:2: every way it goes. */
export const fetchRetime = async (pattern: string, rhythm: string): Promise<TransformResult> =>
  callGo((api) => api.retime(pattern, rhythm))

/** The async pattern sprung, its extra prop thrown with filler (an even throw, 2 by default). */
export const fetchSprung = async (pattern: string, filler = 2): Promise<TransformResult> =>
  callGo((api) => api.sprung(pattern, filler))

/** The async pattern a sprung one was made from. */
export const fetchDesprung = async (pattern: string, filler = 2): Promise<TransformResult> =>
  callGo((api) => api.desprung(pattern, filler))

/** The throws, a siteswap or not, in an order that juggles. */
export const fetchRearrange = async (throws: string): Promise<RearrangeResult> =>
  callGo((api) => api.rearrange(throws))

/** The pattern with one hand moved a beat, between async and sync. */
export const fetchSlide = async (pattern: string): Promise<TransformResult> =>
  callGo((api) => api.slide(pattern))

/**
 * What a typed prefix may complete to, in the generator's terms (a range
 * of period or height as `3-5`), with what only a pattern field asks for. A
 * missing field is free.
 */
export type CompleteParams = Partial<
  Pick<
    GenerateParams,
    'props' | 'height' | 'period' | 'excludeHeights' | 'filter' | 'multiplex' | 'limit'
  >
> & {
  /** Periods a multiple of this, as a pattern derived by repeats and swaps. */
  periodMultipleOf?: number
  /** Periods with no factor in common with this, as Prechac for so many jugglers. */
  periodCoprimeWith?: number
  /** How many jugglers a passing pattern has. */
  jugglers?: number
}

/**
 * Valid patterns that begin with what was typed, best first, and whether
 * what was typed is a pattern already.
 */
export const fetchCompletions = async (
  prefix: string,
  params: CompleteParams,
): Promise<{ patterns: string[]; complete: boolean }> =>
  callGo((api) =>
    api.complete(
      JSON.stringify({
        prefix,
        props: params.props?.toString() ?? '',
        height: params.height ?? '',
        period: params.period ?? '',
        exclude_heights: params.excludeHeights ?? '',
        filters: params.filter ?? '',
        multiplex: params.multiplex?.toString() ?? '',
        limit: params.limit ?? 0,
        period_multiple_of: params.periodMultipleOf ?? 0,
        period_coprime_with: params.periodCoprimeWith ?? 0,
        jugglers: params.jugglers ?? 0,
      }),
    ),
  )

/**
 * A vanilla siteswap in Prechac notation for some jugglers throwing in turn,
 * or a Prechac pattern as a siteswap.
 */
export const fetchPrechac = async (pattern: string, jugglers: number): Promise<PrechacResult> =>
  callGo((api) => api.prechac(pattern, String(jugglers)))

/** Every throw of a pattern's props over some beats, for the ladder diagrams. */
export const fetchLadder = async (pattern: string, repeat: LadderRepeat): Promise<Ladder> =>
  callGo((api) => api.ladder(pattern, ...ladderArgs(repeat)))

export interface LadderTextOptions {
  /** Rows per juggler: 1 draws one axis with arcs, 2 a row for each hand. */
  hands: 1 | 2
}

/** The ladder drawn as plain text, to copy or print. */
export const fetchLadderText = async (
  pattern: string,
  repeat: LadderRepeat,
  { hands }: LadderTextOptions,
): Promise<string> =>
  callGo((api) => api.ladderText(pattern, ...ladderArgs(repeat), String(hands), ''))

/**
 * One move of the Siteswap Explorer: repeat the pattern k times, or swap the
 * landing sites of the throws at two beats. `raw` is the direct result, with the
 * throws still on the beats they were on, `after` the same in canonical rotation.
 */
export interface PatternStep {
  type: 'repeat' | 'swap'
  k: number
  from: number
  to: number
  before: string
  raw: string
  after: string
}

/** Swaps the landing sites of the throws at beats from and to. Rejects with why it cannot. */
export const fetchSwapSites = async (
  pattern: string,
  from: number,
  to: number,
): Promise<PatternStep> => callGo((api) => api.swapSites(pattern, from, to))

/** The pattern juggled k times in a row; k = 1 is the pattern in canonical rotation. */
export const fetchRepeatPattern = async (pattern: string, k: number): Promise<PatternStep> =>
  callGo((api) => api.repeatPattern(pattern, k))

/** The steps that lead from the root pattern to the target (repeat, then swaps). */
export const fetchDerive = async (target: string, root: string): Promise<PatternStep[]> =>
  (await callGo<{ steps: PatternStep[] }>((api) => api.derive(target, root))).steps

export interface FilledGraph {
  /** Patterns in canonical rotation, shortest period first. */
  nodes: string[]
  edges: { a: string; b: string; kind: 'swap' | 'repeat' }[]
  skipped_periods: number[]
  /** Highest period that was filled. */
  cap: number
}

/** Every pattern of the root's props up to a period cap, with the edges between them. */
export const fetchFillPatternGraph = async (
  root: string,
  present: string[],
): Promise<FilledGraph> => callGo((api) => api.fillPatternGraph(root, JSON.stringify(present)))

/** A walk through a state graph, the result of one of the graph app's algorithms. */
export interface GraphWalk {
  /** The states in order; a closed walk ends where it starts. */
  walk: string[]
  /** The throw of each step. */
  throws: string[]
  closed: boolean
  /** The throws as one siteswap, for a closed walk. */
  pattern?: string
  /** For an edge cover, the steps beyond the graph's transitions. */
  repeated: number
  /** For a transition between patterns, the patterns and the throws between them. */
  parts?: { kind: 'pattern' | 'transition'; notation: string; start: number; end: number }[]
}

const graphEdgesJson = (graph: StateGraphData) =>
  JSON.stringify(graph.edges.map(({ source, target }) => ({ source, target })))

/** A shortest walk through every transition of the graph, closed from start or open. */
export const fetchGraphEdgeCover = async (
  graph: StateGraphData,
  open: boolean,
  start: string,
): Promise<GraphWalk> => callGo((api) => api.graphEdgeCover(graphEdgesJson(graph), open, start))

/**
 * A random walk of some steps through the graph, closed (back at start, every
 * such walk equally likely) or open.
 */
export const fetchGraphRandomWalk = async (
  graph: StateGraphData,
  steps: number,
  open: boolean,
  start: string,
): Promise<GraphWalk> =>
  callGo((api) => api.graphRandomWalk(graphEdgesJson(graph), steps, open, start))

/**
 * A shortest walk through the graph, through the states or juggling the patterns:
 * closed, or one way from the first to the last.
 */
export const fetchGraphTransition = async (
  graph: StateGraphData,
  states: string[],
  patterns: string[],
  oneWay: boolean,
): Promise<GraphWalk> =>
  callGo((api) =>
    api.graphTransition(
      graphEdgesJson(graph),
      JSON.stringify(states),
      JSON.stringify(patterns),
      oneWay,
    ),
  )

export interface GenerateParams {
  props: number
  height: string
  period: string
  excludeHeights?: string
  mustHeights?: string
  filter?: string
  sorters?: string
  multiplex?: number
  /** A rhythm, 3:2, to generate its polyrhythms; the period then counts cycles. */
  rhythm?: string
  /** Stop after this many patterns; 0 (or omitted) means no limit. */
  limit?: number
  /** Only the patterns compatible with this four-handed passing interface, `pss`. */
  passingInterface?: string
  /** Return one pattern picked uniformly from all that match; the limit is then ignored. */
  random?: boolean
}

const generateArgs = (params: GenerateParams) =>
  JSON.stringify({
    props: params.props.toString(),
    height: params.height,
    period: params.period,
    exclude_heights: params.excludeHeights ?? '',
    must_heights: params.mustHeights ?? '',
    filters: params.filter ?? '',
    sorters: params.sorters ?? '',
    multiplex: (params.multiplex ?? 1).toString(),
    rhythm: params.rhythm ?? '',
    limit: params.limit ?? 0,
    passing_interface: params.passingInterface ?? '',
    random: params.random ?? false,
  })

export const fetchGeneratedSiteswaps = async (params: GenerateParams): Promise<GenerateResult> =>
  callGo((api) => api.generate(generateArgs(params)))

/**
 * Generates the same patterns as fetchGeneratedSiteswaps, but hands them over
 * in batches while the search is still running, so a long generation can show
 * results as it goes. The returned handle's `cancel` abandons the search; its
 * `result` then rejects with a GoStreamCancelled.
 */
export const streamGeneratedSiteswaps = (
  params: GenerateParams,
  onBatch: (batch: GeneratedSiteswap[]) => void,
): GoStream<GenerateSummary> =>
  streamGo<GenerateSummary>('generateStream', [generateArgs(params)], (chunk) =>
    onBatch(JSON.parse(chunk) as GeneratedSiteswap[]),
  )

// ── Graph JSON ────────────────────────────────────────────────────────────────

interface ApiGraphNode {
  id: string
  label: string
  props: number
  ground: boolean
}
interface ApiGraphEdge {
  from: string
  to: string
  throws: string[]
  label: string
  heights: number[]
}
interface ApiGraphData {
  nodes: ApiGraphNode[]
  edges: ApiGraphEdge[]
}

function adaptApiGraph(data: ApiGraphData): StateGraphData {
  return {
    nodes: data.nodes.map((n) => ({
      id: n.id,
      label: n.label,
      meta: { props: n.props, ground: n.ground },
    })),
    edges: data.edges.map((e) => {
      // The highest throw, for a sync pair or a multiplex: what the edge is colored by.
      const height = Math.max(0, ...e.heights)
      const label = e.label || throwToChar(height)
      const isSelfLoop = e.from === e.to
      return {
        id: makeEdgeId(e.from, e.to, label),
        source: e.from,
        target: e.to,
        label,
        meta: { height, isSelfLoop },
      }
    }),
  }
}

/**
 * The state graph of just a pattern's own states and throws: what the
 * condensed view shows, without enumerating every state of its props and
 * height, which grows combinatorially.
 */
export const fetchPatternGraphJSON = async (pattern: string): Promise<StateGraphData> =>
  adaptApiGraph(await callGo<ApiGraphData>((api) => api.patternGraph(pattern)))

export const fetchGraphJSON = async (
  props: number,
  height: number,
  multiplex: number,
): Promise<StateGraphData> => {
  const data = await callGo<ApiGraphData>((api) =>
    api.graph(props.toString(), height.toString(), multiplex.toString()),
  )
  return adaptApiGraph(data)
}

/** The state graph of solo sync patterns with these props and throws up to height. */
export const fetchSyncGraphJSON = async (props: number, height: number): Promise<StateGraphData> =>
  adaptApiGraph(
    await callGo<ApiGraphData>((api) => api.syncGraph(props.toString(), height.toString())),
  )

// These run in the local WASM module rather than over the network, but they
// are cached like any other read, so they get query options too.
const key = ['siteswap'] as const

export const siteswapQueries = {
  all: () => key,
  info: (pattern: string) =>
    queryOptions({
      queryKey: [...key, 'info', pattern],
      queryFn: () => fetchSiteswapInfo(pattern),
    }),
  diagram: (props: number, height: number) =>
    queryOptions({
      queryKey: [...key, 'diagram', props, height],
      queryFn: () => fetchDiagram(props, height),
    }),
  diagramGrid: (props: number, height: number) =>
    queryOptions({
      queryKey: [...key, 'diagram-grid', props, height],
      queryFn: () => fetchDiagramGrid(props, height),
    }),
  diagramPath: (pattern: string, height: number) =>
    queryOptions({
      queryKey: [...key, 'diagram-path', pattern, height],
      queryFn: () => fetchDiagramPath(pattern, height),
    }),
  /** The state graph of every pattern with these props and height. */
  graph: (props: number, height: number, multiplex: number) =>
    queryOptions({
      queryKey: [...key, 'graph', props, height, multiplex],
      queryFn: () => fetchGraphJSON(props, height, multiplex),
    }),
  /** Every throw of a pattern over some beats, with its prop and orbit. */
  ladder: (pattern: string, repeat: LadderRepeat) =>
    queryOptions({
      queryKey: [...key, 'ladder', pattern, repeat],
      queryFn: () => fetchLadder(pattern, repeat),
    }),
  /** A pattern re-timed onto a rhythm's beats. */
  retime: (pattern: string, rhythm: string) =>
    queryOptions({
      queryKey: [...key, 'retime', pattern, rhythm],
      queryFn: () => fetchRetime(pattern, rhythm),
    }),
  /** An async pattern sprung, its extra prop thrown with the filler. */
  sprung: (pattern: string, filler: number) =>
    queryOptions({
      queryKey: [...key, 'sprung', pattern, String(filler)],
      queryFn: () => fetchSprung(pattern, filler),
    }),
  /** A sprung pattern as the async one it was made from. */
  desprung: (pattern: string, filler: number) =>
    queryOptions({
      queryKey: [...key, 'desprung', pattern, String(filler)],
      queryFn: () => fetchDesprung(pattern, filler),
    }),
  /** A pattern with one hand moved a beat. */
  slide: (pattern: string) =>
    queryOptions({
      queryKey: [...key, 'slide', pattern],
      queryFn: () => fetchSlide(pattern),
    }),
  /** Throws put in an order that juggles. */
  rearrange: (throws: string) =>
    queryOptions({
      queryKey: [...key, 'rearrange', throws],
      queryFn: () => fetchRearrange(throws),
    }),
  /** A pattern to or from Prechac notation, for some jugglers. */
  prechac: (pattern: string, jugglers: number) =>
    queryOptions({
      queryKey: [...key, 'prechac', pattern, jugglers],
      queryFn: () => fetchPrechac(pattern, jugglers),
    }),
  /** The ladder as plain text. */
  ladderText: (pattern: string, repeat: LadderRepeat, options: LadderTextOptions) =>
    queryOptions({
      queryKey: [...key, 'ladder-text', pattern, repeat, options.hands],
      queryFn: () => fetchLadderText(pattern, repeat, options),
    }),
  /** The state graph of every solo sync pattern with these props and height. */
  syncGraph: (props: number, height: number) =>
    queryOptions({
      queryKey: [...key, 'sync-graph', props, height],
      queryFn: () => fetchSyncGraphJSON(props, height),
    }),
  /** The result of swapping two throws' landing sites, or why that cannot be done. */
  swapSites: (pattern: string, from: number, to: number) =>
    queryOptions({
      queryKey: [...key, 'swap-sites', pattern, from, to],
      queryFn: () => fetchSwapSites(pattern, from, to),
      retry: false,
    }),
  /** Just the states one pattern walks through. */
  patternGraph: (pattern: string) =>
    queryOptions({
      queryKey: [...key, 'pattern-graph', pattern],
      queryFn: () => fetchPatternGraphJSON(pattern),
    }),
}
