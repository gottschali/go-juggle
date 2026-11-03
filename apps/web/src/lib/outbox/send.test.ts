import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { OutboxEntry } from './types'

// The API base is read when the client module loads, and a request needs an absolute URL in Node.
let sendEntry: typeof import('./instance').sendEntry
beforeAll(async () => {
  vi.stubEnv('VITE_API_BASE', 'http://localhost/api/v1')
  const module = await import('./instance')
  sendEntry = module.sendEntry
})

const entry: OutboxEntry = {
  seq: 1,
  userId: 'u1',
  group: 's1',
  op: 'session.end',
  path: 'practice-sessions/s1/end',
  method: 'PATCH',
  body: { endedAt: '2026-11-03T10:00:00Z' },
  state: 'pending',
  createdAt: 't',
}

const answer = (status: number, body?: unknown) =>
  vi.fn(
    async () =>
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
  )

afterEach(() => vi.unstubAllGlobals())

describe('sendEntry classifies the response', () => {
  it('2xx is done, with the body; 204 has none', async () => {
    vi.stubGlobal('fetch', answer(200, { id: 's1' }))
    expect(await sendEntry(entry)).toEqual({ kind: 'ok', body: { id: 's1' } })
    vi.stubGlobal('fetch', answer(204))
    expect(await sendEntry(entry)).toEqual({ kind: 'ok', body: undefined })
  })

  it('a network error, a timeout-like failure, 5xx and 429 are retried later', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch')
      }),
    )
    expect(await sendEntry(entry)).toEqual({ kind: 'retry' })
    for (const status of [500, 503, 429]) {
      vi.stubGlobal('fetch', answer(status, { title: 'busy' }))
      expect(await sendEntry(entry)).toEqual({ kind: 'retry' })
    }
  })

  it('401 waits for the user to sign in again', async () => {
    vi.stubGlobal('fetch', answer(401, { title: 'Unauthorized' }))
    expect(await sendEntry(entry)).toEqual({ kind: 'auth' })
  })

  it('another 4xx is refused, with the server detail', async () => {
    vi.stubGlobal('fetch', answer(404, { title: 'Not Found', detail: 'trick not found' }))
    expect(await sendEntry(entry)).toEqual({
      kind: 'refused',
      status: 404,
      detail: 'trick not found',
    })
    vi.stubGlobal('fetch', answer(422, { title: 'Unprocessable Entity' }))
    expect(await sendEntry(entry)).toMatchObject({ kind: 'refused', status: 422 })
  })
})
