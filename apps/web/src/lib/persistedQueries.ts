import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister'
import { partialMatchKey, type QueryClient, type QueryKey } from '@tanstack/react-query'
import { del, get, set } from 'idb-keyval'
import { authQueries } from '../api/auth'
import { practiceQueries } from '../api/practice'
import { tagQueries } from '../api/tags'
import { ALL_TRICKS_LIMIT, trickQueries } from '../api/tricks'

/** How long a saved copy of the reads below is used: an account's session cookie's life. */
export const PERSIST_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000

/** The longest delay a timer takes (2^31 - 1 ms, about 24.8 days): a longer gcTime would collect at once. */
const MAX_TIMER_MS = 2_147_483_647

/**
 * The few reads kept in IndexedDB so the practice UI shows after a reload
 * without a connection (ADR 0004): who is signed in, the sessions and each
 * session's logs (the sessions key is the prefix of both), what the trick
 * picker needs, and the trick library (own and readable tricks, tags) so it can
 * be searched. Everything else (stats, goals, suggestions) is not kept; offline
 * it shows its last in-memory value.
 */
const persistedKeys: QueryKey[] = [
  authQueries.me().queryKey,
  practiceQueries.sessions().queryKey,
  tagQueries.assignments().queryKey,
  trickQueries.leastRecent(ALL_TRICKS_LIMIT).queryKey,
  trickQueries.list().queryKey,
  trickQueries.readable().queryKey,
  tagQueries.list().queryKey,
]

/** Whether the query with this key is kept in IndexedDB. */
export const isPersistedQuery = (key: QueryKey): boolean =>
  persistedKeys.some((persisted) => partialMatchKey(key, persisted))

export const queryPersister = createAsyncStoragePersister({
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
}

/**
 * Forgets what was read for the user, in memory and in the saved copy, at
 * logout: the next person on this device must not see it. Resetting (not
 * invalidating) empties the data first, so the persister cannot save it again.
 */
export async function clearPersistedQueries(queryClient: QueryClient) {
  await queryClient.resetQueries()
  await queryPersister.removeClient()
}
