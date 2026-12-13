import type { QueryClient } from '@tanstack/react-query'
import { authQueries } from '../../api/auth'
import { practiceQueries } from '../../api/practice'
import type { PracticeLog, PracticeSession } from '../../api/types'
import { invalidateQueuedPractice, invalidateSessionEnd } from '../invalidate'
import { ensureSession } from '../session'
import { logIdOf } from './apply'
import { configureOutbox, practiceOutbox, startOutboxFlusher } from './instance'
import type { OutboxEntry } from './types'

/**
 * Puts the server's answer to a sent write into the cache. The entry leaves
 * the outbox right after, taking its overlay on the screen with it, and the
 * refetch that follows may not get through (the connection can drop again).
 */
export function cacheAnswer(queryClient: QueryClient, entry: OutboxEntry, body: unknown) {
  const sessionLogs = {
    queryKey: practiceQueries.sessions().queryKey,
    predicate: (query: { queryKey: readonly unknown[] }) =>
      practiceQueries.isSessionLogsKey(query.queryKey),
  }
  if (entry.op === 'log.delete') {
    const id = logIdOf(entry)
    queryClient.setQueriesData<PracticeLog[]>(sessionLogs, (old) => old?.filter((l) => l.id !== id))
  } else if (!body || typeof body !== 'object') {
    // Nothing to put in.
  } else if (entry.op === 'log.update') {
    const log = body as PracticeLog
    queryClient.setQueriesData<PracticeLog[]>(sessionLogs, (old) =>
      old?.map((l) => (l.id === log.id ? log : l)),
    )
  } else if (entry.op === 'log.create') {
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
}

/**
 * Connects the practice outbox to the app: who is signed in, what to refresh
 * when a write is sent later than the user's action (a queued one that went
 * out after a reconnect), and when to try sending.
 */
export function startPracticeOutbox(queryClient: QueryClient): () => void {
  const currentUser = () => queryClient.getQueryData(authQueries.me().queryKey)?.id ?? null
  configureOutbox({
    currentUser,
    // Signed out, the first practice write starts a guest to hold it, before it is stored.
    ensureUser: async () => (await ensureSession(queryClient)).id,
    onAnswered: (entry, body) => {
      // A user who logged out meanwhile must not have their data put back.
      if (entry.userId === currentUser()) cacheAnswer(queryClient, entry, body)
    },
    onSent: (entry) => {
      if (entry.op === 'log.create' && entry.userId === currentUser()) {
        const id = logIdOf(entry)
        if (id)
          void import('../achievementToast')
            .then(({ celebrateLog }) => celebrateLog(id))
            .catch(() => {})
      }
      if (entry.op === 'session.end') invalidateSessionEnd(queryClient)
      else invalidateQueuedPractice(queryClient)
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
