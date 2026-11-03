import type { QueryClient } from '@tanstack/react-query'
import { authQueries } from '../../api/auth'
import { goalQueries } from '../../api/goals'
import { planQueries } from '../../api/plans'
import { practiceQueries } from '../../api/practice'
import { statsQueries } from '../../api/stats'
import { trickQueries } from '../../api/tricks'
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
