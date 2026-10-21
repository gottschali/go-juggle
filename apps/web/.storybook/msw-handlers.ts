import { http, HttpResponse } from 'msw'
import type { User } from '../src/api/types'

export const signedInUser: User = {
  id: '01960000-0000-7000-8000-000000000001',
  username: 'storybook',
  email: 'storybook@example.com',
  isAdmin: false,
  createdAt: '2026-01-01T00:00:00Z',
}

/** The default: nobody signed in, which is what `auth/me` answers with a 401. */
export const signedOut = http.get('/api/v1/auth/me', () =>
  HttpResponse.json({ detail: 'not logged in' }, { status: 401 }),
)

export const signedIn = http.get('/api/v1/auth/me', () => HttpResponse.json(signedInUser))

export const mswHandlers = [signedOut]
