import { queryOptions } from '@tanstack/react-query'
import type {
  DiagramGrid,
  DiagramPath,
  DiagramResult,
  GeneratedSiteswap,
  GenerateResult,
  GenerateSummary,
  SiteswapInfo,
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

export interface GenerateParams {
  props: number
  height: string
  period: string
  excludeHeights?: string
  mustHeights?: string
  filter?: string
  sorters?: string
  multiplex?: number
  /** Stop after this many patterns; 0 (or omitted) means no limit. */
  limit?: number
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
    limit: params.limit ?? 0,
  })

// ── Pattern tokens ────────────────────────────────────────────────────────────

/** One beat of a parsed pattern, as the reel and the card builder read it. */
export interface BeatToken {
  /** Display string for this beat, e.g. "5", "[43]", "(4,4)", "" for a rest. */
  text: string
  /** Numeric throw heights thrown on this beat (drives the metronome). */
  heights: number[]
  /** True for the implicit empty beat that sync patterns insert. */
  isRest: boolean
}

export interface JugglerTokens {
  tokens: BeatToken[]
}

export interface ParsedPattern {
  valid: boolean
  error?: string
  /** Shared global period across all jugglers. */
  period: number
  /** One entry per juggler: length 1 for solo, N for passing. */
  jugglers: JugglerTokens[]
}

const invalid = (error: string): ParsedPattern => ({
  valid: false,
  error,
  period: 0,
  jugglers: [],
})

export async function parsePattern(notation: string): Promise<ParsedPattern> {
  const trimmed = notation.trim()
  if (!trimmed) {
    return invalid('Enter a siteswap pattern')
  }
  try {
    return await callGo<ParsedPattern>((api) => api.parsePattern(trimmed))
  } catch (err) {
    return invalid(err instanceof Error ? err.message : 'Invalid siteswap')
  }
}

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
      const height = e.heights[0] ?? 0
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
  /** Just the states one pattern walks through. */
  patternGraph: (pattern: string) =>
    queryOptions({
      queryKey: [...key, 'pattern-graph', pattern],
      queryFn: () => fetchPatternGraphJSON(pattern),
    }),
}
