import { apiClient } from './client'
import type {
  DiagramGrid,
  DiagramPath,
  DiagramResult,
  GenerateResult,
  SiteswapInfo,
} from './types'
import type { StateGraphData } from '../lib/siteswapStateGraph'

export const fetchSiteswapInfo = async (pattern: string): Promise<SiteswapInfo> =>
  apiClient.get(`info/${encodeURIComponent(pattern)}`).json<SiteswapInfo>()

export const fetchDiagram = async (props: number, height: number): Promise<DiagramResult> =>
  apiClient
    .get('diagram', {
      searchParams: {
        props: props.toString(),
        height: height.toString(),
      },
    })
    .json<DiagramResult>()

export const fetchDiagramGrid = async (props: number, height: number): Promise<DiagramGrid> =>
  apiClient
    .get('diagram/grid', {
      searchParams: {
        props: props.toString(),
        height: height.toString(),
      },
    })
    .json<DiagramGrid>()

export const fetchDiagramPath = async (pattern: string, height: number): Promise<DiagramPath> =>
  apiClient
    .get(`diagram/path/${encodeURIComponent(pattern)}`, {
      searchParams: {
        height: height.toString(),
      },
    })
    .json<DiagramPath>()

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
  apiClient
    .get('generate', {
      searchParams: {
        props: params.props.toString(),
        height: params.height,
        period: params.period,
        exclude_heights: params.excludeHeights ?? '',
        must_heights: params.mustHeights ?? '',
        filter: params.filter ?? '',
        sorters: params.sorters ?? '',
        multiplex: (params.multiplex ?? 1).toString(),
      },
    })
    .json<GenerateResult>()

// ── Graph JSON ────────────────────────────────────────────────────────────────

interface ApiGraphNode { id: string; label: string; props: number }
interface ApiGraphEdge { from: string; to: string; throws: string[]; label: string }
interface ApiGraphData { nodes: ApiGraphNode[]; edges: ApiGraphEdge[] }

function adaptApiGraph(data: ApiGraphData): StateGraphData {
  return {
    nodes: data.nodes.map((n) => ({ id: n.id })),
    edges: data.edges.map((e) => {
      const isSelfLoop = e.from === e.to
      const firstThrow = parseInt(e.throws[0] ?? '0', 36)
      return {
        source: e.from,
        target: e.to,
        label: Number.isFinite(firstThrow) ? firstThrow : 0,
        displayLabel: e.label,
        curvature: isSelfLoop ? 0.5 : 0.1,
        isSelfLoop,
      }
    }),
  }
}

export const fetchGraphJSON = async (
  props: number,
  height: number,
  multiplex: number,
): Promise<StateGraphData> => {
  const data = await apiClient
    .get('graph', {
      searchParams: {
        props: props.toString(),
        height: height.toString(),
        multiplex: multiplex.toString(),
      },
    })
    .json<ApiGraphData>()
  return adaptApiGraph(data)
}
