import { useQuery } from '@tanstack/react-query'
import { fetchCurrentUser } from '../api/auth'

/**
 * The current session's user, shared under one query key so every caller
 * (session gates, profile UI, ...) sees the same login state and a
 * login invalidates it everywhere at once.
 *
 * retryOnMount is off because the query is read all over the tree, some of
 * it mounted on the query's own loading state (the header's log-in button).
 * A failed fetch leaves the query without data, so refetching it flips the
 * status back to pending, which unmounts those readers and mounts them
 * again when it fails -- each mount asking for another retry, forever.
 * Retrying within a fetch (see main.tsx's retry) still applies.
 */
export function useCurrentUser() {
  return useQuery({ queryKey: ['me'], queryFn: fetchCurrentUser, retryOnMount: false })
}
