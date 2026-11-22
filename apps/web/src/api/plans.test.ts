import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Plan, PlanEntry } from './types'

// What the queue holds, and the writes made to it.
let queued: Partial<PlanEntry>[] = []
const posts: { url: string; json: unknown }[] = []

vi.mock('./client', () => ({
  apiClient: {
    get: () => ({ json: async () => queued }),
    post: (url: string, options?: { json?: unknown }) => {
      posts.push({ url, json: options?.json })
      return { json: async () => ({ id: 'result' }) }
    },
  },
}))

const { putOnUpNext } = await import('./plans')
const queue = { id: 'queue' } as Plan

beforeEach(() => {
  queued = []
  posts.length = 0
})

describe('putOnUpNext', () => {
  it('puts what the queue does not hold on its end', async () => {
    queued = [{ id: 'a', kind: 'trick', trickId: 't1' }]
    await putOnUpNext(queue, { kind: 'trick', trickId: 't2' })
    expect(posts).toHaveLength(1)
    expect(posts[0].url).toBe('practice-sessions/queue/plan')
    expect(posts[0].json).toMatchObject({ kind: 'trick', trickId: 't2' })
  })

  it('moves a trick the queue already holds to the front instead of adding it twice', async () => {
    queued = [
      { id: 'a', kind: 'trick', trickId: 't1' },
      { id: 'b', kind: 'trick', trickId: 't2' },
    ]
    await putOnUpNext(queue, { kind: 'trick', trickId: 't2' })
    expect(posts).toEqual([
      { url: 'practice-plan-entries/b/move', json: { afterId: null, beforeId: 'a' } },
    ])
  })

  it('leaves a trick that is first already where it is', async () => {
    queued = [{ id: 'a', kind: 'trick', trickId: 't1' }]
    await putOnUpNext(queue, { kind: 'trick', trickId: 't1' })
    expect(posts).toEqual([])
  })

  it('adds a note every time: only a trick can be queued once', async () => {
    queued = [{ id: 'a', kind: 'note', note: 'stretch' }]
    await putOnUpNext(queue, { kind: 'note', note: 'stretch' })
    expect(posts).toHaveLength(1)
  })
})
