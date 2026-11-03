import { useSyncExternalStore } from 'react'
import { outboxSnapshot, subscribeOutbox } from '../lib/outbox/instance'

/** The practice writes waiting to be sent (or refused), updated as they change. */
export function useOutboxEntries() {
  return useSyncExternalStore(subscribeOutbox, outboxSnapshot).entries
}

/** Whether sending stopped because the sign-in expired. */
export function useOutboxNeedsSignIn() {
  return useSyncExternalStore(subscribeOutbox, outboxSnapshot).needsSignIn
}

/** Whether the browser says it has a connection, kept up to date. */
export function useOnline() {
  return useSyncExternalStore(
    (notify) => {
      window.addEventListener('online', notify)
      window.addEventListener('offline', notify)
      return () => {
        window.removeEventListener('online', notify)
        window.removeEventListener('offline', notify)
      }
    },
    () => navigator.onLine,
  )
}

/** The ids of the sessions and logs whose create is still in the outbox, and whether it was refused. */
export function useUnsynced(): { has: (id: string) => boolean; failed: (id: string) => boolean } {
  const entries = useOutboxEntries()
  const created = new Map<string, boolean>()
  for (const e of entries) {
    if (e.op !== 'session.create' && e.op !== 'log.create') continue
    const id = (e.body as { id?: string }).id
    if (id) created.set(id, e.state === 'parked')
  }
  return { has: (id) => created.has(id), failed: (id) => created.get(id) === true }
}
