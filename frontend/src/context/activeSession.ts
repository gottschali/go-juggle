import { createContext, useContext } from 'react'
import type { PracticeSession } from '../api/types'

export interface ActiveSession {
  /** The user's running (not yet ended) practice session, if any. */
  session: PracticeSession | null
  /**
   * The running session looks forgotten: untouched for over an hour, and
   * already so when the app saw it (one going quiet while the app is open
   * is ended automatically instead). Its end time is asked for.
   */
  forgotten: boolean
  /** When the running session most likely ended, should it be forgotten. */
  suggestedEnd: Date | null
}

export const ActiveSessionContext = createContext<ActiveSession>({ session: null, forgotten: false, suggestedEnd: null })

/** The running practice session, shared app-wide by ActiveSessionProvider. */
export function useActiveSession(): ActiveSession {
  return useContext(ActiveSessionContext)
}

/** Where a session's page lives. */
export const sessionHref = (id: string) => `/apps/practice-log?session=${id}`
