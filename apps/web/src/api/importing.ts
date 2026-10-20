import { apiClient } from './client'
import type { ImportPlan, ImportResult, ImportTrick } from './types'

/** What importing a practice-records CSV would add; nothing is written. */
export const previewPracticeImport = async (csv: string, tz: string): Promise<ImportPlan> =>
  apiClient.post('import/practice-csv/preview', { json: { csv, tz } }).json<ImportPlan>()

/** Imports a reviewed plan, all or nothing; new tricks get tag (none if empty). */
export const commitPracticeImport = async (
  tricks: ImportTrick[],
  tag: string,
): Promise<ImportResult> =>
  apiClient
    .post('import/practice-csv', { json: { tricks, tag: tag || undefined } })
    .json<ImportResult>()
