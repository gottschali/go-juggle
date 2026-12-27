import { useQuery } from '@tanstack/react-query'
import { authQueries } from '../api/auth'

/** How long an answer holds for what mounts next, which would each ask again. */
const FRESH_MS = 30_000

/**
 * The current session's user, shared under one query key so every caller
 * (session gates, profile UI, ...) sees the same login state and a
 * login invalidates it everywhere at once. The options, retryOnMount
 * included, live in `authQueries.me()`.
 */
export function useCurrentUser() {
  return useQuery({ ...authQueries.me(), staleTime: FRESH_MS })
}
