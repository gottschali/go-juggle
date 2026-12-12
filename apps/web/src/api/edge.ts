import { queryOptions } from '@tanstack/react-query'
import { apiClient } from './client'
import type { components } from './schema'

export type EdgeImportResult = components['schemas']['EdgeImportResultBody']
export type EdgeSummary = components['schemas']['EdgeSummaryBody']
export type EdgePin = components['schemas']['EdgePinBody']
type EdgeImportRequest = components['schemas']['EdgeImportBody']

const key = ['edge'] as const

export const edgeQueries = {
  all: () => key,
  summary: () =>
    queryOptions({
      queryKey: [...key, 'summary'],
      queryFn: () => apiClient.get('import/edge').json<EdgeSummary>(),
    }),
  map: () =>
    queryOptions({
      queryKey: [...key, 'map'],
      queryFn: () => apiClient.get('profile/edge-map').json<EdgePin[]>(),
    }),
}

export const importEdgeAttendance = (body: EdgeImportRequest) =>
  apiClient.post('import/edge', { json: body }).json<EdgeImportResult>()
