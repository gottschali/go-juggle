import { queryOptions } from '@tanstack/react-query'
import type { PropKind } from '../lib/props'
import { apiClient } from './client'
import type {
  ListEntry,
  ListMode,
  ListPathway,
  ListVisibility,
  PatternInput,
  PatternLineResult,
  ReusedTrick,
  TrickList,
} from './types'

/** The current user's lists plus every public and built-in one. */
export const fetchLists = async (): Promise<TrickList[]> =>
  apiClient.get('lists').json<TrickList[]>()

export const fetchList = async (id: string): Promise<TrickList> =>
  apiClient.get(`lists/${id}`).json<TrickList>()

export interface ListFields {
  name: string
  description?: string
  icon?: string
  visibility: ListVisibility
  /** What its tricks are done with, unless they say so themselves; left out for anything. */
  prop?: PropKind
}

export const createList = async (id: string, fields: ListFields): Promise<TrickList> =>
  apiClient.post('lists', { json: { id, ...fields } }).json<TrickList>()

/** Omitted fields are kept; an empty description, icon or prop clears it. */
export const updateList = async (
  id: string,
  patch: Partial<Omit<ListFields, 'prop'>> & { prop?: PropKind | ''; headerImageUrl?: string },
): Promise<TrickList> => apiClient.patch(`lists/${id}`, { json: patch }).json<TrickList>()

export const deleteList = async (id: string): Promise<void> => {
  await apiClient.delete(`lists/${id}`)
}

export const fetchListEntries = async (id: string): Promise<ListEntry[]> =>
  apiClient.get(`lists/${id}/items`).json<ListEntry[]>()

/** What comes after what on a list, the viewer's ticks, and (to the owner) suggested edges. */
export const fetchListPathway = async (id: string): Promise<ListPathway> =>
  apiClient.get(`lists/${id}/pathway`).json<ListPathway>()

/**
 * Switches a list between a sequence and a pathway. The first switch to a
 * pathway turns the list's order into a chain of edges.
 */
export const setListMode = async (id: string, mode: ListMode): Promise<TrickList> =>
  apiClient.put(`lists/${id}/mode`, { json: { mode } }).json<TrickList>()

/** Makes `to` come after `from`; the server answers 422 for an edge that would close a cycle. */
export const addListEdge = async (listId: string, from: string, to: string): Promise<void> => {
  await apiClient.put(`lists/${listId}/edges/${from}/${to}`)
}

export const removeListEdge = async (listId: string, from: string, to: string): Promise<void> => {
  await apiClient.delete(`lists/${listId}/edges/${from}/${to}`)
}

/** "I can do this" on an item, the viewer's own; `false` takes it back. */
export const tickListItem = async (
  listId: string,
  itemId: string,
  ticked: boolean,
): Promise<void> => {
  await (ticked
    ? apiClient.put(`lists/${listId}/items/${itemId}/tick`)
    : apiClient.delete(`lists/${listId}/items/${itemId}/tick`))
}

/**
 * Puts a trick on a list, a no-op if it's already there: for Save to list,
 * which knows the trick, not its item. The list page uses addListItem.
 */
export const addToList = async (listId: string, trickId: string): Promise<void> => {
  await apiClient.put(`lists/${listId}/tricks/${trickId}`)
}

/** Takes a trick off a list, whatever its item (Save to list). */
export const removeFromList = async (listId: string, trickId: string): Promise<void> => {
  await apiClient.delete(`lists/${listId}/tricks/${trickId}`)
}

/**
 * Appends an item to a list: a trick (with an optional note on it) or,
 * without `trickId`, a note. A trick on the list already comes back as its
 * own item, where it is.
 */
export const addListItem = async (
  listId: string,
  item: { id: string; trickId?: string; note?: string },
): Promise<ListEntry> => apiClient.post(`lists/${listId}/items`, { json: item }).json<ListEntry>()

/** Takes an item, a trick or a note, off a list. */
export const removeListItem = async (listId: string, itemId: string): Promise<void> => {
  await apiClient.delete(`lists/${listId}/items/${itemId}`)
}

/** A note item's text (not empty), or the note on a trick item ('' clears it). */
export const setListItemNote = async (listId: string, itemId: string, note: string) => {
  await apiClient.put(`lists/${listId}/items/${itemId}/note`, { json: { note } })
}

/**
 * Moves an item between two neighbours, named by their positions. Omit
 * `after` to move to the start and `before` to move to the end. The server
 * answers 409 when the neighbours are stale, so callers should refetch.
 */
export const moveInList = async (
  listId: string,
  itemId: string,
  neighbours: { after?: string; before?: string },
): Promise<string> => {
  const body = await apiClient
    .post(`lists/${listId}/items/${itemId}/move`, { json: neighbours, retry: 0 })
    .json<{ position: string }>()
  return body.position
}

/**
 * Keeps an order of a list's items (a sort the owner chose) as the list's
 * own. Send the current IDs as well as the new order, notes included.
 * A 409 means the list changed since it was loaded.
 */
export const setListOrder = async (
  listId: string,
  expectedItemIds: string[],
  itemIds: string[],
): Promise<void> => {
  await apiClient.put(`lists/${listId}/order`, { json: { expectedItemIds, itemIds }, retry: 0 })
}

/**
 * Appends patterns to a list, as the user's tricks for them (an existing
 * trick for a pattern is reused, else a siteswap-only one is created).
 * Patterns already on the list are skipped. With `newList`, the list is
 * created under `listId` in the same request, so a failed save leaves no
 * empty list behind. Returns how many were added, and which went in as one
 * of the user's named tricks.
 */
export const addSiteswapsToList = async (
  listId: string,
  notations: string[],
  newList?: ListFields,
): Promise<{ added: number; reused: ReusedTrick[] }> =>
  apiClient
    .post(`lists/${listId}/siteswaps`, { json: { notations, newList } })
    .json<{ added: number; reused: ReusedTrick[] }>()

/**
 * Appends patterns with optional names to a list (the same endpoint as
 * addSiteswapsToList). A named pattern goes in as the user's trick for it
 * by that name, else names their one unnamed trick for it, else becomes a
 * new trick by that name. A pattern that can't go in (not a siteswap, a
 * name another trick has) is skipped and reported in its line rather than
 * failing the rest. With `dryRun`, nothing changes: the lines say what
 * would happen.
 */
export const addPatternsToList = async (
  listId: string,
  patterns: PatternInput[],
  dryRun: boolean,
): Promise<{ added: number; lines: PatternLineResult[] }> => {
  const body = await apiClient
    .post(`lists/${listId}/siteswaps`, { json: { patterns, dryRun } })
    .json<{ added: number; lines?: PatternLineResult[] }>()
  return { added: body.added, lines: body.lines ?? [] }
}

export type DiscoverSort = 'popular' | 'recent'

/** One page of other users' public lists, plus how many match in total. */
export const discoverLists = async (params: {
  q?: string
  /** Only this user's public lists (a username), as their profile shows them. */
  owner?: string
  sort: DiscoverSort
  limit: number
  offset: number
}): Promise<{ lists: TrickList[]; total: number }> =>
  apiClient
    .get('lists/discover', {
      searchParams: { ...params, q: params.q ?? '', owner: params.owner ?? '' },
    })
    .json<{ lists: TrickList[]; total: number }>()

/** Adds someone else's public list to the current user's library. */
export const followList = async (id: string): Promise<TrickList> =>
  apiClient.put(`lists/${id}/follow`).json<TrickList>()

export const unfollowList = async (id: string): Promise<void> => {
  await apiClient.delete(`lists/${id}/follow`)
}

/**
 * Puts one of the user's goals on a list, and its trick on the list if it
 * isn't there yet: a goal belongs to a list item.
 */
export const addGoalToList = async (listId: string, goalId: string): Promise<TrickList> =>
  apiClient.put(`lists/${listId}/goals/${goalId}`).json<TrickList>()

/** Takes a goal off a list; the goal stays on its trick, and the trick on the list. */
export const removeGoalFromList = async (listId: string, goalId: string): Promise<TrickList> =>
  apiClient.delete(`lists/${listId}/goals/${goalId}`).json<TrickList>()

/** Copies a readable list (its items, in order) into a new private list of the current user's. */
export const forkList = async (id: string, copyId: string): Promise<TrickList> =>
  apiClient.post(`lists/${id}/fork`, { json: { id: copyId } }).json<TrickList>()

// Every list-shaped read, under one hierarchical subtree: `['lists']`
// refreshes all of them, `['lists', id]` one list and its items. These used
// to be four unrelated roots ('lists', 'list', 'list-entries' and
// 'lists-discover'), so keeping them in step meant naming each by hand.
const key = ['lists'] as const

export const listQueries = {
  /** Every list read: what to invalidate when a list or its contents change. */
  all: () => key,
  /** The current user's lists plus every public and built-in one. */
  list: () => queryOptions({ queryKey: [...key, 'all'], queryFn: fetchLists }),
  detail: (id: string) => queryOptions({ queryKey: [...key, id], queryFn: () => fetchList(id) }),
  entries: (id: string) =>
    queryOptions({ queryKey: [...key, id, 'entries'], queryFn: () => fetchListEntries(id) }),
  pathway: (id: string) =>
    queryOptions({ queryKey: [...key, id, 'pathway'], queryFn: () => fetchListPathway(id) }),
  discover: (params: {
    q?: string
    owner?: string
    sort: DiscoverSort
    limit: number
    offset: number
  }) =>
    queryOptions({
      queryKey: [
        ...key,
        'discover',
        params.q ?? '',
        params.owner ?? '',
        params.sort,
        params.limit,
        params.offset,
      ],
      queryFn: () => discoverLists(params),
    }),
}
