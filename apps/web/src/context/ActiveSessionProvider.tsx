import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { endPracticeSession } from '../api/practice'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { useSessionOutsidePage } from '../hooks/useSessionOutsidePage'
import { usePracticeSessions, useSessionLogs } from '../hooks/usePracticeReads'
import { invalidateSessionEnd } from '../lib/invalidate'
import { INACTIVITY_LIMIT_MS, lastActivity, suggestedEnd } from '../lib/practiceSession'
import { ActiveSessionContext, type ActiveSession } from './activeSession'

/**
 * The current time, refreshed every minute (fine-grained enough for an
 * hour's inactivity), and a function to refresh it right away.
 */
function useMinuteClock(): [number, () => void] {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [])
  const refresh = useCallback(() => setNow(Date.now()), [])
  return [now, refresh]
}

/**
 * Keeps track of the user's running practice session for the whole app
 * (the header's indicator, the practice log, ...). Reads the same
 * 'practice-sessions' query the practice log does, so starting or ending
 * a session anywhere updates it everywhere.
 *
 * It also catches sessions left running. One that goes an hour without a
 * log or any other change while the app is open is ended, at the likely
 * end (see suggestedEnd). One that was already quiet for that long when
 * the app first saw it is flagged as forgotten instead, so the user is
 * asked when it ended rather than having it guessed behind their back.
 *
 * A session that runs (not a forgotten one) shows outside the page too:
 * on the tab's icon, and in a notification on a phone
 * (useSessionOutsidePage).
 */
export function ActiveSessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const meQuery = useCurrentUser()
  const sessionsQuery = usePracticeSessions({ enabled: Boolean(meQuery.data) })
  const session = (meQuery.data && sessionsQuery.data?.find((s) => !s.endedAt)) || null
  const logsQuery = useSessionLogs(session?.id ?? '', { enabled: Boolean(session) })
  const logs = logsQuery.data
  const [now, refreshNow] = useMinuteClock()
  const activity = session && logs ? lastActivity(session, logs) : null
  const quiet = activity !== null && now - activity > INACTIVITY_LIMIT_MS

  // Sessions seen while still active: only those are ended automatically.
  const [seenActive, setSeenActive] = useState<string[]>([])
  if (session && activity !== null && !quiet && !seenActive.includes(session.id)) {
    setSeenActive([...seenActive, session.id])
  }
  const autoEnd = session !== null && seenActive.includes(session.id)

  useEffect(() => {
    if (!autoEnd || !session || !logs || activity === null) return
    const end = () =>
      endPracticeSession(session.id, suggestedEnd(session, logs).toISOString())
        .then(() => invalidateSessionEnd(queryClient))
        .catch(() => {
          // Left running: ask about it like a forgotten one.
          refreshNow()
          setSeenActive((ids) => ids.filter((id) => id !== session.id))
        })
    const timer = window.setTimeout(end, Math.max(0, activity + INACTIVITY_LIMIT_MS - Date.now()))
    return () => window.clearTimeout(timer)
  }, [autoEnd, session, logs, activity, queryClient, refreshNow])

  const forgotten = quiet && !autoEnd
  // Whether a session runs is known once its logs say whether it's forgotten.
  const known =
    meQuery.isSuccess && (!meQuery.data || sessionsQuery.isSuccess) && (!session || Boolean(logs))
  useSessionOutsidePage(known && !forgotten ? session : null, known)

  const value = useMemo<ActiveSession>(
    () => ({
      session,
      forgotten,
      suggestedEnd: forgotten && session && logs ? suggestedEnd(session, logs, now) : null,
    }),
    [session, forgotten, logs, now],
  )
  return <ActiveSessionContext.Provider value={value}>{children}</ActiveSessionContext.Provider>
}
