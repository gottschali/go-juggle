import 'fake-indexeddb/auto'
import { describe, expect, it, vi } from 'vitest'
import { createOutbox, RefusedError } from './outbox'
import { indexedDbStore, memoryStore } from './store'
import type { NewOutboxEntry, OutboxEntry, OutboxStore, SendResult } from './types'

const entry = (over: Partial<NewOutboxEntry> = {}): NewOutboxEntry => ({
  userId: 'u1',
  group: 's1',
  op: 'log.create',
  path: 'practice-logs',
  method: 'POST',
  body: {},
  ...over,
})

function setup(responses: (e: OutboxEntry) => SendResult, store: OutboxStore = memoryStore()) {
  const sent: OutboxEntry[] = []
  const outbox = createOutbox({
    store,
    send: async (e) => {
      sent.push(e)
      return responses(e)
    },
    currentUser: () => 'u1',
  })
  return { outbox, sent, store }
}

const ok: SendResult = { kind: 'ok', body: { done: true } }

describe('outbox', () => {
  it('sends in seq order and removes what went through', async () => {
    const { outbox, sent } = setup(() => ok)
    await outbox.enqueue(entry({ op: 'session.create', path: 'practice-sessions' }))
    await outbox.enqueue(entry({ op: 'log.create' }))
    await outbox.enqueue(
      entry({ op: 'session.end', method: 'PATCH', path: 'practice-sessions/s1/end' }),
    )
    await outbox.flush()
    expect(sent.map((e) => e.op)).toEqual(['session.create', 'log.create', 'session.end'])
    expect(await outbox.list()).toEqual([])
  })

  it('keeps entries and stops at a network error', async () => {
    let n = 0
    const { outbox, sent } = setup(() => (n++ === 0 ? { kind: 'retry' } : ok))
    await outbox.enqueue(entry())
    await outbox.enqueue(entry({ group: 's2' }))
    await outbox.flush()
    expect(sent).toHaveLength(1)
    expect(await outbox.list()).toHaveLength(2)
    await outbox.flush()
    expect(await outbox.list()).toEqual([])
  })

  it('stops at a 401 and says the user must sign in', async () => {
    const { outbox } = setup(() => ({ kind: 'auth' }))
    await outbox.enqueue(entry())
    await outbox.flush()
    expect(outbox.needsSignIn()).toBe(true)
    expect(await outbox.list()).toHaveLength(1)
  })

  it('parks a refused entry and holds its group, but not other groups', async () => {
    const { outbox, sent } = setup((e) =>
      e.op === 'log.create' && e.group === 's1'
        ? { kind: 'refused', status: 404, detail: 'trick is gone' }
        : ok,
    )
    await outbox.enqueue(entry())
    await outbox.enqueue(
      entry({ op: 'session.end', method: 'PATCH', path: 'practice-sessions/s1/end' }),
    )
    await outbox.enqueue(
      entry({ group: 's2', op: 'session.end', path: 'practice-sessions/s2/end' }),
    )
    await outbox.flush()
    const left = await outbox.list()
    expect(left.map((e) => [e.group, e.op, e.state])).toEqual([
      ['s1', 'log.create', 'parked'],
      ['s1', 'session.end', 'pending'],
    ])
    expect(left[0]?.error).toEqual({ status: 404, detail: 'trick is gone' })
    expect(sent.map((e) => e.group)).toEqual(['s1', 's2'])
    // Held behind the parked entry on the next flush as well.
    await outbox.flush()
    expect(sent).toHaveLength(2)
  })

  it('drops a pause refused as obsolete (the session already ended)', async () => {
    const { outbox } = setup(() => ({ kind: 'refused', status: 409, detail: 'already ended' }))
    await outbox.enqueue(entry({ op: 'session.pause', method: 'PATCH' }))
    await outbox.flush()
    expect(await outbox.list()).toEqual([])
  })

  it('parks any other 409, and treats deleting what is gone as done', async () => {
    const { outbox } = setup((e) =>
      e.op === 'log.delete'
        ? { kind: 'refused', status: 404, detail: 'not found' }
        : { kind: 'refused', status: 409, detail: 'a session holds either singles or a summary' },
    )
    await outbox.enqueue(entry({ op: 'log.update', method: 'PATCH', group: 'l1' }))
    await outbox.enqueue(entry({ op: 'log.delete', method: 'DELETE', group: 'l2' }))
    await outbox.flush()
    expect((await outbox.list()).map((e) => [e.op, e.state])).toEqual([['log.update', 'parked']])
  })

  it('retries a parked entry, and discards a group together', async () => {
    let refuse = true
    const { outbox } = setup(() => (refuse ? { kind: 'refused', status: 404, detail: 'gone' } : ok))
    const a = await outbox.enqueue(entry())
    await outbox.enqueue(entry({ op: 'session.end', method: 'PATCH' }))
    await outbox.flush()
    refuse = false
    await outbox.retry(a.seq)
    expect(await outbox.list()).toEqual([])

    refuse = true
    const b = await outbox.enqueue(entry())
    await outbox.enqueue(entry({ op: 'session.end', method: 'PATCH' }))
    await outbox.enqueue(entry({ group: 's2' }))
    await outbox.flush()
    await outbox.discard(b.seq)
    expect((await outbox.list()).map((e) => e.group)).toEqual(['s2'])
  })

  it("hands one user's entries to another", async () => {
    const { outbox, sent } = setup(() => ok)
    await outbox.enqueue(entry({ userId: 'guest' }))
    await outbox.reassignUser('guest', 'u1')
    expect(sent.map((e) => e.userId)).toEqual(['u1'])
  })

  it('never sends the entries of another user', async () => {
    const { outbox, sent } = setup(() => ok)
    await outbox.enqueue(entry({ userId: 'someone-else' }))
    await outbox.flush()
    expect(sent).toEqual([])
    expect(await outbox.list()).toHaveLength(1)
    await outbox.discardUser('someone-else')
    expect(await outbox.list()).toEqual([])
  })

  describe('submit', () => {
    it('gives the server answer when it went through', async () => {
      const { outbox } = setup(() => ok)
      expect(await outbox.submit(entry())).toEqual({ sent: true, body: { done: true } })
    })

    it('says the write is queued when offline', async () => {
      const { outbox } = setup(() => ({ kind: 'retry' }))
      expect(await outbox.submit(entry())).toEqual({ sent: false })
      expect(await outbox.list()).toHaveLength(1)
    })

    it('throws a refusal and does not keep the entry', async () => {
      const { outbox } = setup(() => ({ kind: 'refused', status: 422, detail: 'bad' }))
      await expect(outbox.submit(entry())).rejects.toBeInstanceOf(RefusedError)
      expect(await outbox.list()).toEqual([])
    })
  })

  it('reports changes, and entries sent later but not ones a submit waited on', async () => {
    const onChange = vi.fn()
    const onSent = vi.fn()
    let online = false
    const outbox = createOutbox({
      store: memoryStore(),
      send: async () => (online ? ok : { kind: 'retry' }),
      currentUser: () => 'u1',
      onChange,
      onSent,
    })
    await outbox.submit(entry())
    expect(onChange).toHaveBeenCalled()
    expect(onSent).not.toHaveBeenCalled()
    online = true
    await outbox.flush()
    expect(onSent).toHaveBeenCalledWith(expect.objectContaining({ op: 'log.create' }), {
      done: true,
    })
  })
})

it('hands the server answer over before the entry leaves the outbox', async () => {
  const store = memoryStore()
  let leftInStore = -1
  const outbox = createOutbox({
    store,
    send: async () => ok,
    currentUser: () => 'u1',
    onAnswered: () => void store.all().then((all) => (leftInStore = all.length)),
  })
  await outbox.submit(entry())
  expect(leftInStore).toBe(1)
})

describe.each([
  ['memory', () => memoryStore()],
  ['IndexedDB', () => indexedDbStore(new IDBFactory())],
])('%s store', (_name, make) => {
  it('keeps entries in seq order and survives updates and removal', async () => {
    const store = make()
    const base = { ...entry(), state: 'pending' as const, createdAt: 't' }
    const a = await store.add(base)
    const b = await store.add(base)
    expect(b.seq).toBeGreaterThan(a.seq)
    await store.put({ ...a, state: 'parked', error: { status: 404, detail: 'x' } })
    await store.remove(b.seq)
    const all = await store.all()
    expect(all).toHaveLength(1)
    expect(all[0]).toMatchObject({ seq: a.seq, state: 'parked' })
  })
})
