import { describe, expect, it } from 'vitest'
import { applyToLogs, applyToSessions, localLog, localSession } from './apply'
import type { OutboxEntry } from './types'

let seq = 0
const entry = (over: Partial<OutboxEntry>): OutboxEntry => ({
  seq: ++seq,
  userId: 'u',
  group: 's1',
  op: 'log.create',
  path: 'practice-logs',
  method: 'POST',
  state: 'pending',
  createdAt: 't',
  ...over,
})

const T0 = '2026-11-03T10:00:00.000Z'
const T1 = '2026-11-03T10:10:00.000Z'
const T2 = '2026-11-03T10:20:00.000Z'

const session = localSession({ id: 's1', startedAt: T0 })

describe('applyToSessions', () => {
  it('shows a queued session, once, even when the server has it too', () => {
    const create = entry({
      op: 'session.create',
      path: 'practice-sessions',
      body: { id: 's1', startedAt: T0 },
    })
    expect(applyToSessions([], [create]).map((s) => s.id)).toEqual(['s1'])
    expect(applyToSessions([session], [create])).toHaveLength(1)
  })

  it('applies pause, resume and end in order', () => {
    const at = (op: OutboxEntry['op'], action: string, body: object) =>
      entry({ op, path: `practice-sessions/s1/${action}`, method: 'PATCH', body })
    const paused = applyToSessions([session], [at('session.pause', 'pause', { at: T1 })])
    expect(paused[0]?.pausedAt).toBe(T1)
    const resumed = applyToSessions(
      [session],
      [at('session.pause', 'pause', { at: T1 }), at('session.resume', 'resume', { at: T2 })],
    )
    expect(resumed[0]).toMatchObject({ pausedAt: null, pausedSeconds: 600 })
    const ended = applyToSessions(
      [session],
      [at('session.end', 'end', { endedAt: T1 }), at('session.end', 'end', { endedAt: T2 })],
    )
    expect(ended[0]?.endedAt).toBe(T1)
  })

  it('closes the open pause when a paused session is ended', () => {
    const paused = { ...session, pausedAt: T1 }
    const end = entry({
      op: 'session.end',
      path: 'practice-sessions/s1/end',
      method: 'PATCH',
      body: { endedAt: T2 },
    })
    expect(applyToSessions([paused], [end])[0]).toMatchObject({
      pausedAt: null,
      pausedSeconds: 600,
    })
  })

  it('applies a note', () => {
    const update = entry({
      op: 'session.update',
      path: 'practice-sessions/s1',
      method: 'PATCH',
      body: { note: 'felt good' },
    })
    expect(applyToSessions([session], [update])[0]?.note).toBe('felt good')
  })
})

describe('applyToLogs', () => {
  const input = {
    id: 'l1',
    sessionId: 's1',
    trickId: 't1',
    metric: 'catches' as const,
    attempts: 1,
    sumValue: 50,
    performedAt: T1,
  }
  const create = entry({ body: input })

  it('adds a queued log of the session, once', () => {
    expect(applyToLogs([], 's1', [create]).map((l) => l.id)).toEqual(['l1'])
    expect(applyToLogs([localLog(input)], 's1', [create])).toHaveLength(1)
    expect(applyToLogs([], 's2', [create])).toEqual([])
  })

  it('edits and deletes, and keeps performed_at order', () => {
    const earlier = localLog({ ...input, id: 'l0', performedAt: T0 })
    const edit = entry({
      op: 'log.update',
      path: 'practice-logs/l1',
      method: 'PATCH',
      body: { attempts: 1, sumValue: 80, performedAt: T2 },
    })
    const logs = applyToLogs([earlier], 's1', [create, edit])
    expect(logs.map((l) => [l.id, l.sumValue])).toEqual([
      ['l0', 50],
      ['l1', 80],
    ])
    const del = entry({ op: 'log.delete', path: 'practice-logs/l1', method: 'DELETE' })
    expect(applyToLogs(logs, 's1', [del]).map((l) => l.id)).toEqual(['l0'])
  })
})
