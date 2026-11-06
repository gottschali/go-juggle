import { describe, expect, it } from 'vitest'
import { authQueries } from '../api/auth'
import { practiceQueries } from '../api/practice'
import { statsQueries } from '../api/stats'
import { tagQueries } from '../api/tags'
import { ALL_TRICKS_LIMIT, trickQueries } from '../api/tricks'
import { isPersistedQuery } from './persistedQueries'

describe('isPersistedQuery', () => {
  it('keeps who is signed in, the sessions and their logs, and what the trick picker reads', () => {
    for (const key of [
      authQueries.me().queryKey,
      practiceQueries.sessions().queryKey,
      practiceQueries.sessionLogs('s1').queryKey,
      trickQueries.leastRecent(ALL_TRICKS_LIMIT).queryKey,
      tagQueries.assignments().queryKey,
      trickQueries.list().queryKey,
      trickQueries.readable().queryKey,
      tagQueries.list().queryKey,
    ]) {
      expect(isPersistedQuery(key), JSON.stringify(key)).toBe(true)
    }
  })

  it('leaves everything else to the network', () => {
    for (const key of [
      practiceQueries.logFeed(20).queryKey,
      trickQueries.leastRecent(5).queryKey,
      statsQueries.all(),
    ]) {
      expect(isPersistedQuery(key), JSON.stringify(key)).toBe(false)
    }
  })
})
