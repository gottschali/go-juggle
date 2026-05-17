import { apiClient } from './client'
import type { DiagramResult, SiteswapInfo } from './types'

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
