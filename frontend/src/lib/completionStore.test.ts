import { describe, expect, it } from 'vitest'
import { LocalStorageCompletionStore } from './completionStore'

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value)
    },
  }
}

describe('LocalStorageCompletionStore', () => {
  it('loads an empty set when nothing is stored', async () => {
    const store = new LocalStorageCompletionStore(fakeStorage())
    expect(await store.load()).toEqual(new Set())
  })

  it('persists completions and removals', async () => {
    const store = new LocalStorageCompletionStore(fakeStorage())
    await store.setCompleted('4112', true)
    await store.setCompleted('5300', true)
    expect(await store.load()).toEqual(new Set(['4112', '5300']))

    await store.setCompleted('4112', false)
    expect(await store.load()).toEqual(new Set(['5300']))
  })

  it('is idempotent', async () => {
    const store = new LocalStorageCompletionStore(fakeStorage())
    await store.setCompleted('4112', true)
    await store.setCompleted('4112', true)
    expect(await store.load()).toEqual(new Set(['4112']))
    await store.setCompleted('9999', false)
    expect(await store.load()).toEqual(new Set(['4112']))
  })

  it('shares state across instances on the same storage', async () => {
    const storage = fakeStorage()
    await new LocalStorageCompletionStore(storage).setCompleted('4112', true)
    expect(await new LocalStorageCompletionStore(storage).load()).toEqual(
      new Set(['4112']),
    )
  })

  it('degrades corrupt or foreign payloads to an empty set', async () => {
    for (const raw of ['not json', '{"v":2,"ids":["x"]}', '{"v":1,"ids":"x"}', '[]']) {
      const store = new LocalStorageCompletionStore(
        fakeStorage({ 'go-juggle-plz-completed': raw }),
      )
      expect(await store.load()).toEqual(new Set())
    }
  })

  it('drops non-string ids from stored payloads', async () => {
    const store = new LocalStorageCompletionStore(
      fakeStorage({ 'go-juggle-plz-completed': '{"v":1,"ids":["4112",7,null]}' }),
    )
    expect(await store.load()).toEqual(new Set(['4112']))
  })
})
