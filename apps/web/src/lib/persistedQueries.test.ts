import { QueryClient, QueryObserver } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { authQueries } from '../api/auth'
import { practiceQueries } from '../api/practice'
import { statsQueries } from '../api/stats'
import { tagQueries } from '../api/tags'
import { ALL_TRICKS_LIMIT, defaultCommunityFilters, trickQueries } from '../api/tricks'
import { listQueries } from '../api/lists'
import { isPersistedQuery, keepPersistedQueries, MAX_KEPT_TRICKS } from './persistedQueries'

const ID = '0190a1b2-c3d4-7e5f-8a6b-7c8d9e0f1a2b'

describe('isPersistedQuery', () => {
  it('keeps who is signed in, the sessions and their logs, and what the trick picker reads', () => {
    for (const key of [
      authQueries.me().queryKey,
      practiceQueries.sessions().queryKey,
      practiceQueries.sessionLogs('s1').queryKey,
      trickQueries.leastRecent(ALL_TRICKS_LIMIT).queryKey,
      tagQueries.assignments().queryKey,
      trickQueries.list().queryKey,
      trickQueries.library().queryKey,
      tagQueries.list().queryKey,
      listQueries.list().queryKey,
      statsQueries.summary().queryKey,
      trickQueries.detail(ID).queryKey,
      trickQueries.note(ID).queryKey,
      trickQueries.stats(ID).queryKey,
      trickQueries.lists(ID).queryKey,
      listQueries.entries(ID).queryKey,
    ]) {
      expect(isPersistedQuery(key), JSON.stringify(key)).toBe(true)
    }
  })

  it('leaves everything else to the network', () => {
    for (const key of [
      practiceQueries.logFeed(20).queryKey,
      trickQueries.leastRecent(5).queryKey,
      statsQueries.all(),
      trickQueries.logs(ID).queryKey,
      trickQueries.graph('owned').queryKey,
      trickQueries.readable().queryKey,
      trickQueries.community(defaultCommunityFilters, 12).queryKey,
    ]) {
      expect(isPersistedQuery(key), JSON.stringify(key)).toBe(false)
    }
  })
})

describe('the cap on kept tricks', () => {
  it('drops the least recently fetched trick, but not one on screen', () => {
    const client = new QueryClient()
    const id = (n: number) => `0190a1b2-c3d4-7e5f-8a6b-${String(n).padStart(12, '0')}`
    const insert = (n: number) => {
      client.setQueryData(trickQueries.detail(id(n)).queryKey, {} as never, { updatedAt: 1000 + n })
    }
    // Fill the cache before subscribing so setup doesn't rescan every previous entry.
    for (let n = 0; n < MAX_KEPT_TRICKS; n++) insert(n)
    keepPersistedQueries(client)
    const visible = new QueryObserver(client, { ...trickQueries.detail(id(0)), enabled: false })
    const unsubscribe = visible.subscribe(() => {})
    insert(MAX_KEPT_TRICKS)
    unsubscribe()
    const keys = client
      .getQueryCache()
      .getAll()
      .map((q) => q.queryKey[1])
    expect(keys).toHaveLength(MAX_KEPT_TRICKS)
    expect(keys).toContain(id(0))
    expect(keys).not.toContain(id(1))
    expect(keys).toContain(id(MAX_KEPT_TRICKS))

    insert(MAX_KEPT_TRICKS + 1)
    expect(client.getQueryData(trickQueries.detail(id(0)).queryKey)).toBeUndefined()
  })
})
