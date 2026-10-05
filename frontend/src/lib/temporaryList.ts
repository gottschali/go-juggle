/**
 * A list of patterns shown on the Lists page without being saved (#92):
 * results from the Siteswap Explorer and the like. It travels in the
 * router's location state, so it survives a reload but not a shared link,
 * and nothing is stored until the user saves it as a list.
 */
export interface TemporaryList {
  title: string
  description?: string
  patterns: string[]
  /** Where the patterns came from, for a way back. */
  source?: { label: string; href: string }
}

/** The Lists page route that shows a temporary list from location state. */
export const TEMPORARY_LIST_PATH = '/apps/lists?view=temporary'

/** Reads a temporary list out of location state, if one is there. */
export function temporaryListFromState(state: unknown): TemporaryList | null {
  const list = (state as { temporaryList?: TemporaryList } | null)?.temporaryList
  return list && Array.isArray(list.patterns) ? list : null
}
