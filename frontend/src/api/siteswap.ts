import type {
  DiagramGrid,
  DiagramPath,
  DiagramResult,
  GenerateResult,
  SiteswapInfo,
} from './types'
import { makeEdgeId, type StateGraphData } from '../lib/siteswapStateGraph'
import { throwToChar } from '../lib/siteswapNotation'
import { callGo } from '@gojuggle/siteswap-core'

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
}

export const fetchGeneratedSiteswaps = async (params: GenerateParams): Promise<GenerateResult> =>
  callGo((api) =>
    api.generate(
      JSON.stringify({
        props: params.props.toString(),
        height: params.height,
        period: params.period,
        exclude_heights: params.excludeHeights ?? '',
        must_heights: params.mustHeights ?? '',
        filters: params.filter ?? '',
        sorters: params.sorters ?? '',
        multiplex: (params.multiplex ?? 1).toString(),
      }),
    ),
  )

// ── Graph JSON ────────────────────────────────────────────────────────────────

interface ApiGraphNode { id: string; label: string; props: number }
interface ApiGraphEdge { from: string; to: string; throws: string[]; label: string }
interface ApiGraphData { nodes: ApiGraphNode[]; edges: ApiGraphEdge[] }

function adaptApiGraph(data: ApiGraphData): StateGraphData {
  return {
    nodes: data.nodes.map((n) => ({ id: n.id, label: n.label, meta: { props: n.props } })),
    edges: data.edges.map((e) => {
      const firstThrow = parseInt(e.throws[0] ?? '0', 36)
      const height = Number.isFinite(firstThrow) ? firstThrow : 0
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
