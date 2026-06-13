import { apiClient } from './client'
import type { DiagramResult, GenerateResult, SiteswapInfo } from './types'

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

export interface GenerateParams {
  props: number
  height: string
  period: string
  excludeHeights?: string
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
        filter: params.filter ?? '',
        sorters: params.sorters ?? '',
        multiplex: (params.multiplex ?? 1).toString(),
      },
    })
    .json<GenerateResult>()
