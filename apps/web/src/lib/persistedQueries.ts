import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister'
import type { QueryClient, QueryKey } from '@tanstack/react-query'
import { del, get, set } from 'idb-keyval'
import { authQueries } from '../api/auth'
import { practiceQueries } from '../api/practice'
import { tagQueries } from '../api/tags'
import { ALL_TRICKS_LIMIT, trickQueries } from '../api/tricks'

/** How long a saved copy of the reads below is used: the session cookie's life. */
export const PERSIST_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000

/** The longest delay a timer takes (2^31 - 1 ms, about 24.8 days): a longer gcTime would collect at once. */
const MAX_TIMER_MS = 2_147_483_647

/**
 * The few reads kept in IndexedDB so the practice UI shows after a reload
 * without a connection (ADR 0004): who is signed in, the sessions, a
 * session's logs, and what the trick picker needs. Everything else (stats,
 * goals, suggestions) is not kept; offline it shows its last in-memory value.
 */
export function isPersistedQuery(key: QueryKey): boolean {
  const [root, second, third, fourth] = key
  if (root === 'me') return true
  if (root === 'practice') return second === 'sessions' && (key.length === 2 || fourth === 'logs')
  if (root === 'tricks') return second === 'least-recent' && third === ALL_TRICKS_LIMIT
  if (root === 'tags') return second === 'assignments'
  return false
}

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
  for (const queryKey of [
    authQueries.me().queryKey,
    practiceQueries.sessions().queryKey,
    tagQueries.assignments().queryKey,
    trickQueries.leastRecent(ALL_TRICKS_LIMIT).queryKey,
  ]) {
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
