import { useQuery } from '@tanstack/react-query'
import { useMemo, type ReactNode } from 'react'
import { fetchPracticeSessions } from '../api/practice'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { ActiveSessionContext, type ActiveSession } from './activeSession'

/**
 * Keeps track of the user's running practice session for the whole app
 * (the header's indicator, the practice log, ...). Reads the same
 * 'practice-sessions' query the practice log does, so starting or ending
 * a session anywhere updates it everywhere.
 */
export function ActiveSessionProvider({ children }: { children: ReactNode }) {
  const meQuery = useCurrentUser()
  const sessionsQuery = useQuery({
    queryKey: ['practice-sessions'],
    queryFn: fetchPracticeSessions,
    enabled: Boolean(meQuery.data),
  })
  const session = (meQuery.data && sessionsQuery.data?.find((s) => !s.endedAt)) || null
  const value = useMemo<ActiveSession>(() => ({ session }), [session])
  return <ActiveSessionContext.Provider value={value}>{children}</ActiveSessionContext.Provider>
}
