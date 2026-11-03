import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { practiceQueries } from '../api/practice'
import type { PracticeLog, PracticeSession } from '../api/types'
import { applyToLogs, applyToSessions } from '../lib/outbox/apply'
import { useOutboxEntries } from './useOutboxEntries'
import { useCurrentUser } from './useCurrentUser'

/**
 * The user's sessions as the server said, with writes still waiting in the
 * outbox applied (ADR 0004), so a refetch never makes a pending write vanish.
 * Use this, not `useQuery(practiceQueries.sessions())`, wherever sessions are shown.
 */
export function usePracticeSessions(options: { enabled?: boolean } = {}) {
  const query = useQuery({ ...practiceQueries.sessions(), ...options })
  const user = useCurrentUser().data?.id
  const entries = useOutboxEntries()
  const data = useMemo<PracticeSession[] | undefined>(
    () =>
      query.data &&
      applyToSessions(
        query.data,
        entries.filter((e) => e.userId === user),
      ),
    [query.data, entries, user],
  )
  return { ...query, data }
}

/**
 * A session's logs with the outbox's log writes applied, like
 * `usePracticeSessions`. While the session's own create is still in the
 * outbox the server has no such session (its logs would be a 404), so
 * nothing is fetched and the logs are those queued so far.
 */
export function useSessionLogs(sessionId: string, options: { enabled?: boolean } = {}) {
  const user = useCurrentUser().data?.id
  const entries = useOutboxEntries()
  const pendingCreate = entries.some(
    (e) => e.op === 'session.create' && (e.body as { id?: string }).id === sessionId,
  )
  const query = useQuery({
    ...practiceQueries.sessionLogs(sessionId),
    ...options,
    enabled: options.enabled !== false && !pendingCreate,
  })
  const data = useMemo<PracticeLog[] | undefined>(() => {
    const base = query.data ?? (pendingCreate ? [] : undefined)
    return (
      base &&
      applyToLogs(
        base,
        sessionId,
        entries.filter((e) => e.userId === user),
      )
    )
  }, [query.data, pendingCreate, entries, user, sessionId])
  return { ...query, data }
}
