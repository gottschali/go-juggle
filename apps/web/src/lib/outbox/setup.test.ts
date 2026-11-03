import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { practiceQueries } from '../../api/practice'
import type { PracticeLog, PracticeSession } from '../../api/types'
import { localLog, localSession } from './apply'
import { cacheAnswer } from './setup'
import type { OutboxEntry } from './types'

const entry = (over: Partial<OutboxEntry>): OutboxEntry => ({
  seq: 1,
  userId: 'u',
  group: 's1',
  op: 'log.create',
  path: 'practice-logs',
  method: 'POST',
  state: 'pending',
  createdAt: 't',
  ...over,
})

const session = localSession({ id: 's1', startedAt: '2026-11-03T10:00:00Z' })
const log = (id: string, sumValue = 10): PracticeLog => ({
  ...localLog({
    id,
    sessionId: 's1',
    trickId: 't1',
    metric: 'catches',
    attempts: 1,
    performedAt: '2026-11-03T10:05:00Z',
  }),
  sumValue,
})

function client() {
  const queryClient = new QueryClient()
  queryClient.setQueryData<PracticeSession[]>(practiceQueries.sessions().queryKey, [])
  queryClient.setQueryData<PracticeLog[]>(practiceQueries.sessionLogs('s1').queryKey, [log('l0')])
  return queryClient
}

const logs = (queryClient: QueryClient) =>
  queryClient.getQueryData<PracticeLog[]>(practiceQueries.sessionLogs('s1').queryKey)

describe('cacheAnswer', () => {
  it('adds a created log and session once', () => {
    const queryClient = client()
    cacheAnswer(queryClient, entry({}), log('l1'))
    cacheAnswer(queryClient, entry({}), log('l1'))
    expect(logs(queryClient)?.map((l) => l.id)).toEqual(['l0', 'l1'])

    const created = entry({ op: 'session.create' })
    cacheAnswer(queryClient, created, session)
    cacheAnswer(queryClient, created, session)
    expect(queryClient.getQueryData(practiceQueries.sessions().queryKey)).toEqual([session])
  })

  it('replaces an edited log and drops a deleted one', () => {
    const queryClient = client()
    cacheAnswer(queryClient, entry({ op: 'log.update', path: 'practice-logs/l0' }), log('l0', 99))
    expect(logs(queryClient)?.[0]?.sumValue).toBe(99)
    cacheAnswer(queryClient, entry({ op: 'log.delete', path: 'practice-logs/l0' }), undefined)
    expect(logs(queryClient)).toEqual([])
  })

  it('replaces a session an end answered with', () => {
    const queryClient = client()
    queryClient.setQueryData(practiceQueries.sessions().queryKey, [session])
    const ended = { ...session, endedAt: '2026-11-03T11:00:00Z' }
    cacheAnswer(queryClient, entry({ op: 'session.end', path: 'practice-sessions/s1/end' }), ended)
    expect(queryClient.getQueryData(practiceQueries.sessions().queryKey)).toEqual([ended])
  })
})
