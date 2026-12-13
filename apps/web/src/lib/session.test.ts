import { QueryClient, type QueryFunctionContext } from '@tanstack/react-query'
import { HTTPError } from 'ky'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { authQueries } from '../api/auth'
import type { User } from '../api/types'
import { ensureSession, signedInRead } from './session'

const startGuest = vi.hoisted(() => vi.fn())
vi.mock('../api/auth', async (original) => ({
  ...(await original<typeof import('../api/auth')>()),
  startGuest,
}))

const user = (id: string, isGuest = false): User => ({
  id,
  username: id,
  email: isGuest ? '' : `${id}@example.com`,
  isGuest,
  isAdmin: false,
  createdAt: '2026-12-13T10:00:00Z',
})

/** A client whose session check has answered: `me` signed in, or null for nobody. */
function signedIn(me: User | null) {
  const client = new QueryClient()
  client.setQueryData(authQueries.me().queryKey, me)
  return client
}

const context = (client: QueryClient) => ({ client }) as QueryFunctionContext

beforeEach(() => {
  startGuest.mockReset()
})

describe('signedInRead', () => {
  it('answers empty signed out, without asking the server', async () => {
    const fetch = vi.fn(async () => ['a trick'])
    const read = signedInRead([], fetch)
    expect(await read(context(signedIn(null)))).toEqual([])
    expect(fetch).not.toHaveBeenCalled()
  })

  it('asks the server signed in', async () => {
    const read = signedInRead([], async () => ['a trick'])
    expect(await read(context(signedIn(user('u'))))).toEqual(['a trick'])
  })

  it('waits for a session check under way, as on a page load or right after a login', async () => {
    const client = signedIn(null)
    const check = checkSession(client)
    const fetch = vi.fn(async () => ['a trick'])
    const read = signedInRead([], fetch)(context(client))
    check.answer(user('u'))
    expect(await read).toEqual(['a trick'])

    const again = checkSession(client)
    const signedOutRead = signedInRead([], fetch)(context(client))
    again.answer(null)
    expect(await signedOutRead).toEqual([])
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('asks when the session check fails, and takes a 401 for empty', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const check = checkSession(client)
    const fetch = vi.fn(async (): Promise<string[]> => {
      throw new HTTPError(
        new Response(null, { status: 401 }),
        new Request('http://localhost/api/v1/tricks'),
        {} as never,
      )
    })
    const read = signedInRead([], fetch)(context(client))
    check.fail()
    expect(await read).toEqual([])
    expect(fetch).toHaveBeenCalledOnce()
  })
})

/** Starts a session check that answers when the test says so. */
function checkSession(client: QueryClient) {
  let resolve: (me: User | null) => void = () => {}
  let reject: (error: Error) => void = () => {}
  const answered = new Promise<User | null>((res, rej) => {
    resolve = res
    reject = rej
  })
  void client
    .query({ queryKey: authQueries.me().queryKey, queryFn: () => answered })
    .catch(() => {})
  return { answer: (me: User | null) => resolve(me), fail: () => reject(new Error('offline')) }
}

describe('ensureSession', () => {
  it('keeps the signed-in user', async () => {
    expect(await ensureSession(signedIn(user('u')))).toEqual(user('u'))
    expect(startGuest).not.toHaveBeenCalled()
  })

  it('starts one guest signed out, for writes made at once, and signs it in', async () => {
    const guest = user('g', true)
    // The guest route answers with the id only; the whole user comes from the session read.
    startGuest.mockResolvedValue({ id: 'g' })
    const client = signedIn(null)
    const me = vi.spyOn(client, 'fetchQuery').mockImplementation(async () => {
      client.setQueryData(authQueries.me().queryKey, guest)
      return guest
    })
    const [first, second] = await Promise.all([ensureSession(client), ensureSession(client)])
    expect(first).toEqual(guest)
    expect(second).toEqual(guest)
    expect(startGuest).toHaveBeenCalledOnce()
    expect(me).toHaveBeenCalledOnce()
    expect(client.getQueryData(authQueries.me().queryKey)).toEqual(guest)
  })
})
