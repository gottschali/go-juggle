import { queryOptions } from '@tanstack/react-query'
import { HTTPError } from 'ky'
import { apiClient } from './client'
import type { User } from './types'

/**
 * Fetches the current session's user, or null if not logged in. A 401 is
 * the expected "not logged in" response here, not an error to surface.
 */
export const fetchCurrentUser = async (): Promise<User | null> => {
  try {
    return await apiClient.get('auth/me').json<User>()
  } catch (err) {
    if (err instanceof HTTPError && err.response.status === 401) {
      return null
    }
    throw err
  }
}

export const login = async (email: string, password: string): Promise<User> =>
  apiClient.post('auth/login', { json: { email, password } }).json<User>()

export const register = async (input: {
  email: string
  username: string
  password: string
  newsEmails?: boolean
}): Promise<User> => apiClient.post('auth/register', { json: input }).json<User>()

/** The format the server accepts for a username (users_username_format). */
export const USERNAME_PATTERN = /^[A-Za-z0-9_.-]{4,20}$/

export const logout = async (): Promise<void> => {
  await apiClient.post('auth/logout')
}

/**
 * The server's message for a failed request (huma's problem+json `detail`),
 * falling back to the HTTP status text.
 */
export const errorMessage = async (err: unknown): Promise<string> => {
  if (err instanceof HTTPError) {
    // ky parses the body into `data` itself and consumes the response doing
    // it, so reading `err.response` here would throw; `data` is the string
    // fallback or undefined when the body was not JSON.
    const body = err.data
    if (typeof body === 'object' && body !== null && 'detail' in body) {
      const { detail } = body as { detail?: string }
      if (detail) return detail
    }
    return err.response.statusText || err.message
  }
  return err instanceof Error ? err.message : String(err)
}

const key = ['me'] as const

export const authQueries = {
  all: () => key,
  /**
   * The current session's user, read all over the tree under one key so
   * every caller (session gates, profile UI, ...) sees the same login state.
   *
   * retryOnMount is off because some of those readers are mounted on this
   * query's own loading state (the header's log-in button). A failed fetch
   * leaves the query without data, so refetching it flips the status back to
   * pending, which unmounts those readers and mounts them again when it
   * fails -- each mount asking for another retry, forever. Retrying within a
   * fetch (see main.tsx's retry) still applies.
   */
  me: () => queryOptions({ queryKey: key, queryFn: fetchCurrentUser, retryOnMount: false }),
}
