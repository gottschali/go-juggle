import { apiClient } from './client'
import type { ListEntry, ListVisibility, TrickList } from './types'

/** The current user's lists plus every public and built-in one. */
export const fetchLists = async (): Promise<TrickList[]> => apiClient.get('lists').json<TrickList[]>()

export const fetchList = async (id: string): Promise<TrickList> => apiClient.get(`lists/${id}`).json<TrickList>()

export interface ListFields {
  name: string
  description?: string
  icon?: string
  visibility: ListVisibility
}

export const createList = async (id: string, fields: ListFields): Promise<TrickList> =>
  apiClient.post('lists', { json: { id, ...fields } }).json<TrickList>()

/** Omitted fields are kept; an empty description or icon clears it. */
export const updateList = async (id: string, patch: Partial<ListFields>): Promise<TrickList> =>
  apiClient.patch(`lists/${id}`, { json: patch }).json<TrickList>()

export const deleteList = async (id: string): Promise<void> => {
  await apiClient.delete(`lists/${id}`)
}

export const fetchListEntries = async (id: string): Promise<ListEntry[]> =>
  apiClient.get(`lists/${id}/items`).json<ListEntry[]>()

/** Appends a trick to the list; a no-op if it's already there. */
export const addToList = async (listId: string, trickId: string): Promise<void> => {
  await apiClient.put(`lists/${listId}/items/${trickId}`)
}

export const removeFromList = async (listId: string, trickId: string): Promise<void> => {
  await apiClient.delete(`lists/${listId}/items/${trickId}`)
}

/**
 * Moves a trick between two neighbours, named by their positions. Omit
 * `after` to move to the start and `before` to move to the end. The server
 * answers 409 when the neighbours are stale, so callers should refetch.
 */
export const moveInList = async (
  listId: string,
  trickId: string,
  neighbours: { after?: string; before?: string },
): Promise<string> => {
  const body = await apiClient
    .post(`lists/${listId}/items/${trickId}/move`, { json: neighbours, retry: 0 })
    .json<{ position: string }>()
  return body.position
}

/**
 * Appends patterns to a list, as the user's tricks for them (an existing
 * trick for a pattern is reused, else a siteswap-only one is created).
 * Patterns already on the list are skipped. Returns how many were added.
 */
export const addSiteswapsToList = async (listId: string, notations: string[]): Promise<number> => {
  const body = await apiClient.post(`lists/${listId}/siteswaps`, { json: { notations } }).json<{ added: number }>()
  return body.added
}
