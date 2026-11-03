import { useOnline } from '../hooks/useOnline'
import { useOutboxEntries, useOutboxNeedsSignIn } from '../hooks/useOutboxEntries'
import { practiceOutbox } from '../lib/outbox/instance'
import { SyncStatus } from './SyncStatus'

/** `SyncStatus` for the signed-in user's practice outbox, in the header. */
export function SyncIndicator() {
  return (
    <SyncStatus
      entries={useOutboxEntries()}
      online={useOnline()}
      needsSignIn={useOutboxNeedsSignIn()}
      onRetry={(seq) => void practiceOutbox.retry(seq)}
      onDiscard={(seq) => void practiceOutbox.discard(seq)}
    />
  )
}
