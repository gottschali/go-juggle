import { createContext, useContext } from 'react'
import type { PracticeSession } from '../api/types'

export interface ActiveSession {
  /** The user's running (not yet ended) practice session, if any. */
  session: PracticeSession | null
}

export const ActiveSessionContext = createContext<ActiveSession>({ session: null })

/** The running practice session, shared app-wide by ActiveSessionProvider. */
export function useActiveSession(): ActiveSession {
  return useContext(ActiveSessionContext)
}

/** Where a session's page lives. */
export const sessionHref = (id: string) => `/apps/practice-log?session=${id}`
