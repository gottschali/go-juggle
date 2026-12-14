import { apiClient } from './client'
import type { PatternRecord } from './types'

/** What jugglers on juggling-records.com have done on a trick's pattern, one row per unit. */
export const fetchTrickRecords = async (trickId: string): Promise<PatternRecord[]> =>
  (await apiClient.get(`tricks/${trickId}/records`).json<{ records: PatternRecord[] }>()).records
