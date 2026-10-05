import { apiClient } from './client'
import type { StatsSummary } from './types'

/** Totals across all of the current user's practice. */
export const fetchStatsSummary = async (): Promise<StatsSummary> => apiClient.get('stats/summary').json<StatsSummary>()
