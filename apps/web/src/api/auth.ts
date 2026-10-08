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
}): Promise<User> =>
  apiClient.post('auth/register', { json: input }).json<User>()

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
    try {
      const body = (await err.response.clone().json()) as { detail?: string }
      if (body.detail) return body.detail
    } catch {
      // not JSON; fall through
    }
    return err.response.statusText || err.message
  }
  return err instanceof Error ? err.message : String(err)
}
