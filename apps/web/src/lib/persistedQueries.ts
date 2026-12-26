import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister'
import { partialMatchKey, type QueryClient, type QueryKey } from '@tanstack/react-query'
import {
  persistQueryClientRestore,
  persistQueryClientSubscribe,
  type PersistQueryClientOptions,
} from '@tanstack/react-query-persist-client'
import { del, get, set } from 'idb-keyval'
import { authQueries } from '../api/auth'
import type { User } from '../api/types'
import { criterionQueries } from '../api/criteria'
import { goalQueries } from '../api/goals'
import { listQueries } from '../api/lists'
import { planQueries } from '../api/plans'
import { practiceQueries } from '../api/practice'
import { settingsQueries } from '../api/settings'
import { statsQueries } from '../api/stats'
import { tagQueries } from '../api/tags'
import { ALL_TRICKS_LIMIT, trickQueries } from '../api/tricks'

/** How long a saved copy of the reads below is used: a guest's session cookie's life unused, the longest. */
const PERSIST_MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000

/** The longest delay a timer takes (2^31 - 1 ms, about 24.8 days): a longer gcTime would collect at once. */
const MAX_TIMER_MS = 2_147_483_647

/**
 * The few reads kept in IndexedDB so the practice UI shows after a reload
 * without a connection (ADR 0004): who is signed in, the sessions and each
 * session's logs (the sessions key is the prefix of both), what the trick
 * picker needs, and the trick library (own and library tricks, tags) so it can
 * be searched, the user's lists, settings, criteria, plans and goals, the stats
 * summary, and the reads behind a trick's or a list's page (capped). Everything else (stats, goals, suggestions) is not kept; offline
 * it shows its last in-memory value.
 */
const persistedKeys: QueryKey[] = [
  authQueries.me().queryKey,
  practiceQueries.sessions().queryKey,
  tagQueries.assignments().queryKey,
  trickQueries.leastRecent(ALL_TRICKS_LIMIT).queryKey,
  trickQueries.list().queryKey,
  trickQueries.library().queryKey,
  tagQueries.list().queryKey,
  listQueries.list().queryKey,
  settingsQueries.current().queryKey,
  criterionQueries.list().queryKey,
  planQueries.list().queryKey,
  goalQueries.list().queryKey,
  statsQueries.summary().queryKey,
]

/** The most tricks, and lists, whose own reads are kept; the least recently read go first. */
export const MAX_KEPT_TRICKS = 1000
const MAX_KEPT_LISTS = 200

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * What is kept for one trick (its detail page) or one list (its page), the
 * first two parts of the key being the root and the id. Capped, see
 * `trimKeptEntities`.
 */
const entityReads: Record<string, readonly (string | undefined)[]> = {
  tricks: [undefined, 'links', 'references', 'note', 'lists', 'stats'],
  lists: [undefined, 'entries'],
}

/** The entity (`tricks/<id>`, `lists/<id>`) a kept per-entity read belongs to, if it is one. */
function entityOf(key: QueryKey): string | undefined {
  const [root, id, part, ...rest] = key
  if (typeof root !== 'string' || typeof id !== 'string' || !UUID.test(id)) return undefined
  if (rest.length > 0 || !entityReads[root]?.includes(part as string | undefined)) return undefined
  return `${root}/${id}`
}

/** Whether the query with this key is kept in IndexedDB. */
export const isPersistedQuery = (key: QueryKey): boolean =>
  persistedKeys.some((persisted) => partialMatchKey(key, persisted)) || entityOf(key) !== undefined

const queryPersister = createAsyncStoragePersister({
  storage: {
    getItem: async (name) => (await get<string>(name)) ?? null,
    setItem: (name, value) => set(name, value),
    removeItem: (name) => del(name),
  },
  key: 'gojuggle-query-cache',
  throttleTime: 1000,
})

/**
 * Gives the persisted reads a cache life as long as the saved copy's, so
 * they are not collected before they can be restored.
 */
export function keepPersistedQueries(queryClient: QueryClient) {
  for (const queryKey of persistedKeys) {
    queryClient.setQueryDefaults(queryKey, { gcTime: MAX_TIMER_MS })
  }
  // Per-entity keys carry an id, so they cannot be listed: the whole subtree
  // gets the long life (a restored query is built before anything observes it).
  for (const queryKey of [trickQueries.all(), listQueries.all()]) {
    queryClient.setQueryDefaults(queryKey, { gcTime: MAX_TIMER_MS })
  }
  queryClient.getQueryCache().subscribe((event) => {
    if (event.type === 'updated' && event.action.type === 'success') {
      if (entityOf(event.query.queryKey)) trimKeptEntities(queryClient)
      if (partialMatchKey(event.query.queryKey, meKey)) checkCacheOwner(queryClient)
    }
  })
}

const meKey = authQueries.me().queryKey

/**
 * Whose reads the cache holds, as far as this page knows: the saved copy's
 * user on restore, then each answer of the session check. Null for nobody's.
 */
let cacheOwner: string | null = null

/**
 * Forgets the reads when the session check answers for another user or for
 * nobody: a session ended elsewhere (logged out everywhere, expired) must not
 * leave the account's data on this device for the next person.
 */
function checkCacheOwner(queryClient: QueryClient) {
  const state = queryClient.getQueryState(meKey)
  if (state?.status !== 'success') return
  const user = state.data?.id ?? null
  const owner = cacheOwner
  cacheOwner = user
  if (owner !== null && user !== owner) void clearPersistedQueries(queryClient)
}

/**
 * Takes the saved copy's user as the cache's owner once it is restored, and
 * checks it against the session check if that answered first (restoring
 * leaves a newer answer in place, so the account's reads would sit beside a
 * signed-out session).
 */
async function checkRestoredOwner(queryClient: QueryClient) {
  const saved = await queryPersister.restoreClient()
  const me = saved?.clientState.queries.find((q) => partialMatchKey(q.queryKey, meKey))
  cacheOwner = (me?.state.data as User | null | undefined)?.id ?? null
  checkCacheOwner(queryClient)
}

/**
 * Puts the saved reads into the cache, and saves them again whenever they
 * change. The app renders once this is done (main.tsx) rather than inside a
 * PersistQueryClientProvider, which renders the whole app a second time when
 * the reads are there: a phone was busy for most of a second with that.
 */
export async function restorePersistedQueries(queryClient: QueryClient) {
  const options: PersistQueryClientOptions = {
    queryClient,
    persister: queryPersister,
    maxAge: PERSIST_MAX_AGE_MS,
    buster: __APP_VERSION__,
    dehydrateOptions: {
      shouldDehydrateQuery: (query) =>
        query.state.status === 'success' && isPersistedQuery(query.queryKey),
    },
  }
  try {
    await persistQueryClientRestore(options)
    await checkRestoredOwner(queryClient)
  } catch {
    // Without a readable copy the reads come from the server.
  }
  persistQueryClientSubscribe(options)
}

/**
 * Keeps the saved per-trick and per-list reads to the `MAX_KEPT_*` most
 * recently fetched, by dropping the rest from the cache (and so from the saved
 * copy). One a screen is showing is never dropped.
 */
export function trimKeptEntities(queryClient: QueryClient) {
  const entities = new Map<string, { latest: number; shown: boolean }>()
  const queries = queryClient.getQueryCache().getAll()
  for (const query of queries) {
    const entity = entityOf(query.queryKey)
    if (!entity) continue
    const seen = entities.get(entity) ?? { latest: 0, shown: false }
    seen.latest = Math.max(seen.latest, query.state.dataUpdatedAt)
    seen.shown ||= query.getObserversCount() > 0
    entities.set(entity, seen)
  }
  for (const [root, max] of [
    ['tricks', MAX_KEPT_TRICKS],
    ['lists', MAX_KEPT_LISTS],
  ] as const) {
    const mine = [...entities].filter(([entity]) => entity.startsWith(`${root}/`))
    const dropped = new Set(
      mine
        .filter(([, e]) => !e.shown)
        .sort((a, b) => a[1].latest - b[1].latest)
        .slice(0, Math.max(0, mine.length - max))
        .map(([entity]) => entity),
    )
    for (const query of queries) {
      const entity = entityOf(query.queryKey)
      if (entity && dropped.has(entity)) queryClient.getQueryCache().remove(query)
    }
  }
}

/**
 * Forgets what was read for the user, in memory and in the saved copy, at
 * logout: the next person on this device must not see it. Resetting (not
 * invalidating) empties the data first, so the persister cannot save it again.
 */
export async function clearPersistedQueries(queryClient: QueryClient) {
  cacheOwner = null
  await queryClient.resetQueries()
  await queryPersister.removeClient()
}
