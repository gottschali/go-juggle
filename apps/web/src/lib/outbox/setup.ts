import type { QueryClient } from '@tanstack/react-query'
import { authQueries } from '../../api/auth'
import { goalQueries } from '../../api/goals'
import { planQueries } from '../../api/plans'
import { practiceQueries } from '../../api/practice'
import { statsQueries } from '../../api/stats'
import { trickQueries } from '../../api/tricks'
import type { PracticeLog, PracticeSession } from '../../api/types'
import { invalidateSessionEnd } from '../invalidate'
import { configureOutbox, practiceOutbox, startOutboxFlusher } from './instance'

/**
 * Connects the practice outbox to the app: who is signed in, what to refresh
 * when a write is sent later than the user's action (a queued one that went
 * out after a reconnect), and when to try sending.
 */
export function startPracticeOutbox(queryClient: QueryClient): () => void {
  configureOutbox({
    currentUser: () => queryClient.getQueryData(authQueries.me().queryKey)?.id ?? null,
    onAnswered: (entry, body) => {
      // The server's answer goes into the cache at once: the entry leaves the
      // outbox right after, and the refetch that follows may not get through.
      if (!body || typeof body !== 'object') return
      if (entry.op === 'log.create') {
        const log = body as PracticeLog
        if (!log.sessionId) return
        queryClient.setQueryData<PracticeLog[]>(
          practiceQueries.sessionLogs(log.sessionId).queryKey,
          (old) => (old && !old.some((l) => l.id === log.id) ? [...old, log] : old),
        )
      } else if (entry.op.startsWith('session.')) {
        const session = body as PracticeSession
        queryClient.setQueryData<PracticeSession[]>(practiceQueries.sessions().queryKey, (old) => {
          if (!old) return old
          return old.some((s) => s.id === session.id)
            ? old.map((s) => (s.id === session.id ? session : s))
            : [session, ...old]
        })
      }
    },
    onSent: (entry) => {
      if (entry.op === 'session.end') {
        invalidateSessionEnd(queryClient)
        return
      }
      for (const queryKey of [
        practiceQueries.all(),
        trickQueries.all(),
        goalQueries.all(),
        statsQueries.all(),
        planQueries.all(),
      ]) {
        void queryClient.invalidateQueries({ queryKey })
      }
    },
  })
  // Signing in (or the first answer of /auth/me) is a reason to send.
  const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
    if (event.type === 'updated' && event.query.queryKey[0] === authQueries.me().queryKey[0]) {
      void practiceOutbox.flush()
    }
  })
  const stop = startOutboxFlusher()
  return () => {
    unsubscribe()
    stop()
  }
}
