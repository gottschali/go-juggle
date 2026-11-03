import { useMemo, useSyncExternalStore } from 'react'
import { createdId } from '../lib/outbox/apply'
import { outboxSnapshot, subscribeOutbox } from '../lib/outbox/instance'
import { useCurrentUser } from './useCurrentUser'

/**
 * The signed-in user's practice writes waiting to be sent (or refused),
 * updated as they change. Another user's entries on this device are not
 * shown: they wait for that user to sign in.
 */
export function useOutboxEntries() {
  const user = useCurrentUser().data?.id
  const { entries } = useSyncExternalStore(subscribeOutbox, outboxSnapshot)
  return useMemo(() => entries.filter((e) => e.userId === user), [entries, user])
}

/** Whether sending stopped because the sign-in expired. */
export function useOutboxNeedsSignIn() {
  return useSyncExternalStore(subscribeOutbox, outboxSnapshot).needsSignIn
}

/** Which sessions and logs have their create still in the outbox, and whether it was refused. */
export function useUnsynced(): { has: (id: string) => boolean; failed: (id: string) => boolean } {
  const entries = useOutboxEntries()
  return useMemo(() => {
    const created = new Map<string, boolean>()
    for (const e of entries) {
      const id = e.op === 'session.create' || e.op === 'log.create' ? createdId(e) : undefined
      if (id) created.set(id, e.state === 'parked')
    }
    return { has: (id) => created.has(id), failed: (id) => created.get(id) === true }
  }, [entries])
}
