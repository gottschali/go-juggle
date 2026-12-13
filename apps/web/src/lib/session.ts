import type { QueryClient, QueryFunctionContext } from '@tanstack/react-query'
import { HTTPError } from 'ky'
import { authQueries, startGuest } from '../api/auth'
import type { User } from '../api/types'

// Guest by default (#446): the pages that keep a user's own data open
// without an account, empty, and the account (a guest, ADR 0004) is made
// by the first write rather than on page load, so a crawler or a one-off
// visitor leaves no user behind.

const meKey = authQueries.me().queryKey

/**
 * The signed-in user, or null. Waits for the session check when it has not
 * answered yet or is out of date (right after a login or a logout).
 */
export async function sessionUser(client: QueryClient): Promise<User | null> {
  const state = client.getQueryState(meKey)
  if (state?.data !== undefined && !state.isInvalidated && state.fetchStatus === 'idle') {
    return state.data
  }
  return client.query(authQueries.me())
}

/** The guest being started, so two writes at once make one guest. */
let starting: Promise<User> | null = null

/**
 * The signed-in user, starting a guest first when there is none. Every
 * write of a user's own data goes through it: a mutation by saying
 * `meta: { startsGuest: true }` (main.tsx's mutation cache calls this before
 * it runs), a practice write by the outbox.
 */
export async function ensureSession(client: QueryClient): Promise<User> {
  const user = await sessionUser(client)
  if (user) return user
  starting ??= startGuest()
    .then(async () => {
      // The guest route names the guest by id only: read the session's user
      // again, so every reader (the header's profile icon, the outbox) gets
      // a whole one. fetchQuery puts it in the cache at once.
      const guest = await client.fetchQuery({ ...authQueries.me(), staleTime: 0 })
      if (!guest) throw new Error('Could not start a guest account.')
      // Every read so far answered for nobody.
      void client.invalidateQueries()
      return guest
    })
    .finally(() => {
      starting = null
    })
  return starting
}

/**
 * A query function for the signed-in user's own data that answers `empty`
 * without a session, as the server would for a new guest, instead of the
 * server's 401: signed out, a page shows its empty state. It waits for the
 * session check (restored from storage, a page load checks it again) and,
 * signed out, does not ask the server at all.
 */
export function signedInRead<T>(
  empty: T,
  fetch: (context: QueryFunctionContext) => Promise<T>,
): (context: QueryFunctionContext) => Promise<T> {
  return async (context) => {
    // A failed (or cancelled) session check is no answer: ask, and let a 401 say it.
    const me = await sessionUser(context.client).catch(() => undefined)
    if (me === null) return empty
    try {
      return await fetch(context)
    } catch (error) {
      if (error instanceof HTTPError && error.response.status === 401) return empty
      throw error
    }
  }
}
