import { useSyncExternalStore } from 'react'
import { outboxSnapshot, subscribeOutbox } from '../lib/outbox/instance'

/** The practice writes waiting to be sent (or refused), updated as they change. */
export function useOutboxEntries() {
  return useSyncExternalStore(subscribeOutbox, outboxSnapshot)
}
