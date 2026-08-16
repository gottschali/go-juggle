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

export const devLogin = async (email: string): Promise<User> =>
  apiClient.post('auth/dev-login', { json: { email } }).json<User>()

export const logout = async (): Promise<void> => {
  await apiClient.post('auth/logout')
}
