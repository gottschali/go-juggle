import { useQuery } from '@tanstack/react-query'
import { fetchCurrentUser } from '../api/auth'

/**
 * The current session's user, shared under one query key so every caller
 * (session gates, profile UI, ...) sees the same login state and a
 * dev-login invalidates it everywhere at once.
 */
export function useCurrentUser() {
  return useQuery({ queryKey: ['me'], queryFn: fetchCurrentUser })
}
