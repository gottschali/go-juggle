import { queryOptions } from '@tanstack/react-query'
import { HTTPError, isNetworkError } from 'ky'
import { apiClient } from './client'
import type { User } from './types'
import i18next from 'i18next'

/**
 * Fetches the current session's user, or null if not logged in, which the
 * server answers with 204 No Content.
 */
export const fetchCurrentUser = async (): Promise<User | null> => {
  const response = await apiClient.get('auth/me')
  return response.status === 204 ? null : response.json<User>()
}

export const login = async (email: string, password: string): Promise<User> =>
  apiClient.post('auth/login', { json: { email, password } }).json<User>()

/** Starts a guest account: no email or password, kept by the session cookie alone (ADR 0004). */
/**
 * Starts a guest account and signs it in. The answer names the guest by id
 * only: read the session's user (`authQueries.me`) for the rest.
 */
export const startGuest = async (): Promise<Pick<User, 'id'>> =>
  apiClient.post('auth/guest').json<Pick<User, 'id'>>()

/** Makes the signed-in guest an account: an email, a username and a password on the same user. */
export const upgradeGuest = async (input: {
  email: string
  username: string
  password: string
  newsEmails?: boolean
}): Promise<User> => apiClient.post('auth/upgrade', { json: input }).json<User>()

/** Logs the signed-in guest into an existing account, keeping what the guest made or dropping it. */
export const mergeGuest = async (input: {
  email: string
  password: string
  keep: boolean
}): Promise<User> => apiClient.post('auth/merge-guest', { json: input }).json<User>()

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

/** Ends every session of the account, this one included, and its devices' reminders. Not for a guest. */
export const logoutEverywhere = async (): Promise<void> => {
  await apiClient.post('auth/logout-everywhere')
}

/**
 * The server's message for a failed request (huma's problem+json `detail`),
 * falling back to the HTTP status text; a request that never got an answer
 * says so.
 */
export const errorMessage = (err: unknown): string => {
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
  // Not ky's "Request failed due to a network error: GET <url>": offline is
  // the usual cause, and a write the outbox does not keep needs a connection.
  if (isNetworkError(err)) return i18next.t('account.noConnectionServer')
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
