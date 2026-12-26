import { HTTPError } from 'ky'
import type { SortStatus } from '../lib/urlState'
import { queryOptions } from '@tanstack/react-query'
import type { PropKind } from '../lib/props'
import { looksLikeSiteswap } from '../lib/siteswapDetect'
import { difficultyNarrows, emptyTrickFilter } from '../lib/trickFilter'
import { apiClient } from './client'
import {
  fetchLeastRecentlyPracticed,
  fetchTrickLogs,
  fetchTrickPattern,
  fetchTrickStats,
} from './practice'
import { fetchTrickRate } from './rate'
import { fetchTrickRecords } from './records'
import { fetchSiteswapInfo } from './siteswap'
import type {
  CommunityCatalog,
  CommunityCatalogItem,
  CommunityMergePreview,
  LinkKind,
  PracticeFilter,
  PublicationPreview,
  ReferenceKind,
  Trick,
  TrickAnimation,
  TrickGraph,
  TrickGroup,
  TrickInput,
  TrickLibraryEntry,
  TrickLink,
  TrickNote,
  TrickReference,
} from './types'
import { signedInRead } from '../lib/session'

/** The current user's own tricks. */
export const fetchTricks = async (): Promise<Trick[]> => apiClient.get('tricks').json<Trick[]>()

const fetchTrickLibrary = async (): Promise<Trick[]> =>
  apiClient.get('tricks', { searchParams: { scope: 'library' } }).json<Trick[]>()

const fetchArchivedTricks = (): Promise<Trick[]> =>
  apiClient.get('tricks', { searchParams: { scope: 'archived' } }).json<Trick[]>()

const fetchTrickLibraryEntry = async (id: string): Promise<TrickLibraryEntry | null> => {
  try {
    return await apiClient.get(`tricks/${id}/library`).json<TrickLibraryEntry>()
  } catch (error) {
    if (error instanceof HTTPError && error.response.status === 404) return null
    throw error
  }
}

export const setTrickLibraryArchived = (
  id: string,
  archived: boolean,
): Promise<TrickLibraryEntry> =>
  apiClient.put(`tricks/${id}/library`, { json: { archived } }).json<TrickLibraryEntry>()

export interface CommunityCatalogFilters {
  q: string
  props: number[]
  difficulty: [number, number]
  page: number
  /** By a table column (name, siteswap, props, difficulty) or popularity; most popular first without it. */
  sort?: SortStatus
}

/** The community's own order: the tricks most jugglers use first. */
export const communityDefaultSort: SortStatus = { columnAccessor: 'popularity', direction: 'desc' }

export const defaultCommunityFilters: CommunityCatalogFilters = {
  q: '',
  props: [],
  difficulty: emptyTrickFilter.difficulty,
  page: 1,
}

export const communityPageSize = 24

const fetchCommunityCatalog = (
  { q, props, difficulty, page, sort = communityDefaultSort }: CommunityCatalogFilters,
  pageSize: number,
  signal: AbortSignal,
): Promise<CommunityCatalog> =>
  apiClient
    .get('tricks/community', {
      signal,
      searchParams: {
        q,
        props: props.filter((n) => n > 0 && n <= 32767).join(',') || undefined,
        difficulty: difficultyNarrows(difficulty) ? difficulty.join(',') : undefined,
        sort: `${sort.direction === 'desc' ? '-' : ''}${sort.columnAccessor}`,
        limit: pageSize,
        offset: Math.min((page - 1) * pageSize, 2_147_483_647),
      },
    })
    .json<CommunityCatalog>()

/** The community's trick of the week, or null while it has no trick to pick. */
const fetchWeeklyTrick = async (signal: AbortSignal): Promise<CommunityCatalogItem | null> => {
  try {
    return await apiClient.get('tricks/community/weekly', { signal }).json<CommunityCatalogItem>()
  } catch (error) {
    if (error instanceof HTTPError && error.response.status === 404) return null
    throw error
  }
}

export const addCommunityTrick = async (id: string): Promise<void> => {
  await apiClient.post(`tricks/${id}/library`)
}

export const addCommunityBasics = async (): Promise<void> => {
  await apiClient.post('tricks/community/basics')
}

/** Library tricks and readable private tricks from lists. The catalog is paginated. */
export const fetchReadableTricks = async (): Promise<Trick[]> =>
  apiClient.get('tricks', { searchParams: { scope: 'readable' } }).json<Trick[]>()

/** A trick the viewer can read, including through a supplied list. */
export const fetchTrick = async (id: string, listId?: string): Promise<Trick> =>
  apiClient.get(listId ? `lists/${listId}/tricks/${id}` : `tricks/${id}`).json<Trick>()

export const createTrick = async (id: string, fields: TrickInput): Promise<Trick> =>
  apiClient.post('tricks', { json: { id, ...fields } }).json<Trick>()

/**
 * The pattern a new trick with this siteswap is stored as (its canonical
 * rotation: 1663 becomes 6631), and the user's tricks that already have it
 * in any rotation.
 */
export const fetchSamePattern = async (siteswap: string): Promise<TrickGroup> =>
  apiClient.get('tricks/same-pattern', { searchParams: { siteswap } }).json<TrickGroup>()

/** Every group of the user's tricks that share a pattern: candidates for merging. */
export const fetchDuplicateTricks = async (): Promise<TrickGroup[]> =>
  apiClient.get('tricks/duplicates').json<TrickGroup[]>()

/**
 * Folds sources into target: their logs, goals, tags, links, relations,
 * list places, and notes move to it, and they are deleted. fields become
 * the target's own.
 */
export const mergeTricks = async (
  target: string,
  sources: string[],
  fields: TrickInput,
): Promise<Trick> =>
  apiClient
    .post(`tricks/${target}/merge`, { json: { sources, ...fields }, timeout: 60_000 })
    .json<Trick>()

const fetchCommunityMergePreview = (id: string, targetId: string): Promise<CommunityMergePreview> =>
  apiClient
    .get(`tricks/${id}/community-merge`, { searchParams: { targetId } })
    .json<CommunityMergePreview>()

export const moderateCommunityMerge = (id: string, targetId: string): Promise<Trick> =>
  apiClient
    .post(`tricks/${id}/community-merge`, { json: { targetId }, timeout: 60_000 })
    .json<Trick>()

const fetchSharedCommunityMatches = (
  id: string,
  listId?: string,
): Promise<PublicationPreview['matches']> =>
  apiClient
    .get(`tricks/${id}/community-matches`, { searchParams: { listId } })
    .json<PublicationPreview['matches']>()

const fetchPublicationPreview = (id: string): Promise<PublicationPreview> =>
  apiClient.get(`tricks/${id}/publication`).json<PublicationPreview>()

export const publishTrick = (
  id: string,
  fields: { name: string; description: string; publicLinkIds?: string[] },
): Promise<Trick> => apiClient.post(`tricks/${id}/publication`, { json: fields }).json<Trick>()

export const unpublishTrick = (id: string): Promise<Trick> =>
  apiClient.delete(`tricks/${id}/publication`).json<Trick>()

export const mergeIntoCommunityTrick = (id: string, targetId: string): Promise<Trick> =>
  apiClient.post(`tricks/${id}/use-community`, { json: { targetId } }).json<Trick>()

export const renameTrick = async (id: string, name: string): Promise<Trick> =>
  apiClient.patch(`tricks/${id}`, { json: { name } }).json<Trick>()

/** Replaces every editable field; omitted fields are cleared. */
export const updateTrick = async (id: string, fields: TrickInput): Promise<Trick> =>
  apiClient.put(`tricks/${id}`, { json: fields }).json<Trick>()

/** Sets how a trick is animated; null animates it with the defaults again. */
export const setTrickAnimation = async (
  id: string,
  animation: TrickAnimation | null,
): Promise<Trick> =>
  animation
    ? apiClient.put(`tricks/${id}/animation`, { json: animation }).json<Trick>()
    : apiClient.delete(`tricks/${id}/animation`).json<Trick>()

export const deleteTrick = async (id: string): Promise<void> => {
  await apiClient.delete(`tricks/${id}`)
}

/** Copies a readable trick, with its links, into the current user's library. */
export const copyTrick = async (id: string, copyId: string, listId?: string): Promise<Trick> =>
  apiClient
    .post(`tricks/${id}/copy`, { json: { id: copyId }, searchParams: { listId } })
    .json<Trick>()

export const fetchTrickLinks = async (trickId: string, listId?: string): Promise<TrickLink[]> =>
  apiClient.get(`tricks/${trickId}/links`, { searchParams: { listId } }).json<TrickLink[]>()

export const addTrickLink = async (
  trickId: string,
  link: { id: string; kind: LinkKind; url: string; label?: string; startSeconds?: number },
): Promise<TrickLink> => apiClient.post(`tricks/${trickId}/links`, { json: link }).json<TrickLink>()

export const setTrickLinkStart = async (
  trickId: string,
  linkId: string,
  startSeconds: number | null,
): Promise<TrickLink> =>
  apiClient
    .put(`tricks/${trickId}/links/${linkId}/start`, { json: { startSeconds } })
    .json<TrickLink>()

export const removeTrickLink = async (trickId: string, linkId: string): Promise<void> => {
  await apiClient.delete(`tricks/${trickId}/links/${linkId}`)
}

export const fetchTrickReferences = async (
  trickId: string,
  listId?: string,
): Promise<TrickReference[]> =>
  apiClient
    .get(`tricks/${trickId}/references`, { searchParams: { listId } })
    .json<TrickReference[]>()

// The endpoint answers 204, so there is no body to read: ky 2 throws on
// `.json()` of an empty response where ky 1 quietly returned ''.
export const addTrickReference = async (
  trickId: string,
  ref: { id: string; toTrickId: string; kind: ReferenceKind },
): Promise<void> => {
  await apiClient.post(`tricks/${trickId}/references`, { json: ref })
}

export const removeTrickReference = async (trickId: string, refId: string): Promise<void> => {
  await apiClient.delete(`tricks/${trickId}/references/${refId}`)
}

export const fetchTrickNote = async (trickId: string): Promise<TrickNote> =>
  apiClient.get(`tricks/${trickId}/note`).json<TrickNote>()

/** Saves the current user's private note; a blank note and no difficulty deletes it. */
export const saveTrickNote = async (
  trickId: string,
  note: { note?: string; difficulty?: number },
): Promise<TrickNote> => apiClient.put(`tricks/${trickId}/note`, { json: note }).json<TrickNote>()

/** Ids of the current user's lists that hold this trick. */
export const fetchListsContaining = async (trickId: string): Promise<string[]> =>
  apiClient.get(`tricks/${trickId}/lists`).json<string[]>()

const SHOWN_WITH: Partial<Record<PropKind, string>> = { clubs: 'Club', rings: 'Ring' }

/**
 * A trick's display name: its name, else its siteswap. The built-in names
 * count balls ("Five Ball Cascade") though the trick is done with anything
 * (doc/adr/0014), so with clubs, its own prop or the one it is shown with, a
 * community trick reads "Five Club Cascade". A user's own name stays as typed.
 */
export const trickLabel = (
  trick: Pick<Trick, 'name' | 'siteswap'> & Partial<Pick<Trick, 'community' | 'prop'>>,
  shownWith?: PropKind | null,
): string => {
  const prop = trick.prop ?? shownWith
  const word = trick.community && prop ? SHOWN_WITH[prop] : undefined
  const name = word ? trick.name?.replace(/(?<=^[A-Z][a-z]+ )Ball\b/, word) : trick.name
  return name ?? trick.siteswap ?? '(unnamed)'
}

/**
 * A new trick's fields from just a typed name: a name that is itself a
 * valid siteswap ("531") gets that siteswap too, in its canonical
 * rotation ("441" for "144").
 */
export async function trickFieldsFromName(name: string): Promise<TrickInput> {
  if (!looksLikeSiteswap(name)) return { name }
  const info = await fetchSiteswapInfo(name.trim())
  return info.valid ? { name, siteswap: info.normalized || name.trim() } : { name }
}

/** The relations between tricks: those touching the user's own ('owned'), or among every trick they can read. */
export const fetchTrickGraph = async (scope: 'owned' | 'readable'): Promise<TrickGraph> =>
  apiClient.get('tricks/graph', { searchParams: { scope } }).json<TrickGraph>()

/**
 * Enough least-recently-practised tricks to stand in for the whole library.
 * The pickers and the places that only need a trick's name read the recency
 * list rather than a second trick query, so they share one cache entry.
 */
export const ALL_TRICKS_LIMIT = 500

// The cache subtree every trick-shaped read lives under. Hierarchical by
// construction, so `['tricks']` covers all of them and `['tricks', id]`
// covers one trick's detail, logs, stats, tags on lists, and so on. The
// practice-derived reads (logs, stats, pattern, rate, least recently practised)
// are about tricks, so they sit here rather than under `['practice']`,
// even though their fetchers live in ./practice.
const key = ['tricks'] as const
const practiceMatchKey = [...key, 'practice-matches'] as const

export const trickQueries = {
  /** Every trick read: what to invalidate when a trick is created, merged or deleted. */
  all: () => key,
  allPracticeMatches: () => practiceMatchKey,
  practiceMatches: (filter: PracticeFilter) =>
    queryOptions({
      queryKey: [...practiceMatchKey, filter],
      queryFn: signedInRead([], ({ signal }) =>
        apiClient.post('stats/trick-matches', { json: filter, signal }).json<string[]>(),
      ),
    }),
  list: () => queryOptions({ queryKey: [...key, 'own'], queryFn: signedInRead([], fetchTricks) }),
  library: () =>
    queryOptions({ queryKey: [...key, 'library'], queryFn: signedInRead([], fetchTrickLibrary) }),
  community: (filters: CommunityCatalogFilters, pageSize = communityPageSize) =>
    queryOptions({
      queryKey: [...key, 'community', filters, pageSize],
      queryFn: ({ signal }) => fetchCommunityCatalog(filters, pageSize, signal),
    }),
  weekly: () =>
    queryOptions({
      queryKey: [...key, 'community', 'weekly'],
      queryFn: ({ signal }) => fetchWeeklyTrick(signal),
      staleTime: 60 * 60 * 1000,
    }),
  archive: () =>
    queryOptions({ queryKey: [...key, 'archive'], queryFn: signedInRead([], fetchArchivedTricks) }),
  libraryEntry: (id: string) =>
    queryOptions({
      queryKey: [...key, id, 'library'],
      queryFn: () => fetchTrickLibraryEntry(id),
    }),
  readable: () =>
    queryOptions({ queryKey: [...key, 'readable-picker'], queryFn: fetchReadableTricks }),
  /** One trick and everything hanging off it: its logs, stats, tags, note, links. */
  allForTrick: (id: string) => [...key, id],
  detail: (id: string, listId?: string) =>
    queryOptions({
      queryKey: listId ? [...key, id, 'from-list', listId] : [...key, id],
      queryFn: () => fetchTrick(id, listId),
    }),
  communityMergePreview: (id: string, targetId: string | null) =>
    queryOptions({
      queryKey: [...key, id, 'community-merge-preview', targetId],
      queryFn: () => fetchCommunityMergePreview(id, targetId ?? ''),
      enabled: targetId !== null,
    }),
  sharedCommunityMatches: (id: string, listId?: string) =>
    queryOptions({
      queryKey: [...key, id, 'community-matches', listId],
      queryFn: () => fetchSharedCommunityMatches(id, listId),
    }),
  publication: (id: string) =>
    queryOptions({
      queryKey: [...key, id, 'publication'],
      queryFn: () => fetchPublicationPreview(id),
    }),
  links: (id: string, listId?: string) =>
    queryOptions({
      queryKey: listId ? [...key, id, 'links', listId] : [...key, id, 'links'],
      queryFn: () => fetchTrickLinks(id, listId),
    }),
  references: (id: string, listId?: string) =>
    queryOptions({
      queryKey: listId ? [...key, id, 'references', listId] : [...key, id, 'references'],
      queryFn: () => fetchTrickReferences(id, listId),
    }),
  note: (id: string) =>
    queryOptions({ queryKey: [...key, id, 'note'], queryFn: () => fetchTrickNote(id) }),
  /** The ids of the current user's lists that hold this trick. */
  lists: (id: string) =>
    queryOptions({ queryKey: [...key, id, 'lists'], queryFn: () => fetchListsContaining(id) }),
  logs: (id: string, limit = 20) =>
    queryOptions({
      queryKey: [...key, id, 'logs', limit],
      queryFn: () => fetchTrickLogs(id, limit),
    }),
  stats: (id: string) =>
    queryOptions({ queryKey: [...key, id, 'stats'], queryFn: () => fetchTrickStats(id) }),
  pattern: (id: string) =>
    queryOptions({ queryKey: [...key, id, 'pattern'], queryFn: () => fetchTrickPattern(id) }),
  /** The catches-per-minute rate a duration and a catch count convert at (#203). */
  rate: (id: string) =>
    queryOptions({ queryKey: [...key, id, 'rate'], queryFn: () => fetchTrickRate(id) }),
  records: (id: string) =>
    queryOptions({ queryKey: [...key, id, 'records'], queryFn: () => fetchTrickRecords(id) }),
  samePattern: (siteswap: string) =>
    queryOptions({
      queryKey: [...key, 'same-pattern', siteswap],
      // Signed out, no trick shares it, and the server is not there to say how it is stored.
      queryFn: signedInRead({ pattern: siteswap, tricks: [] }, () => fetchSamePattern(siteswap)),
    }),
  duplicates: () =>
    queryOptions({ queryKey: [...key, 'duplicates'], queryFn: fetchDuplicateTricks }),
  graph: (scope: 'owned' | 'readable') =>
    queryOptions({ queryKey: [...key, 'graph', scope], queryFn: () => fetchTrickGraph(scope) }),
  /**
   * Tricks by how long ago they were last practised. Used both for the
   * handful of suggestions on the practice panel and for the full list the
   * trick pickers read, which used to be two cache entries under two
   * unrelated keys ('least-recent' and 'tricks-least-recent') that most
   * call sites invalidated only one of.
   */
  leastRecent: (limit: number, excludeSnoozed = false, sessionId?: string) =>
    queryOptions({
      queryKey: [...key, 'least-recent', limit, excludeSnoozed, sessionId ?? null],
      queryFn: signedInRead([], () =>
        fetchLeastRecentlyPracticed(limit, excludeSnoozed, sessionId),
      ),
    }),
  /** Every least-recently-practised read, whatever its limit. */
  allLeastRecent: () => [...key, 'least-recent'],
}
