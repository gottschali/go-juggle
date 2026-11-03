import { useCurrentUser } from '../hooks/useCurrentUser'
import { useOnline, useOutboxEntries, useOutboxNeedsSignIn } from '../hooks/useOutboxEntries'
import { practiceOutbox } from '../lib/outbox/instance'
import { SyncStatus } from './SyncStatus'

/** `SyncStatus` for the signed-in user's practice outbox, in the header. */
export function SyncIndicator() {
  const user = useCurrentUser().data?.id
  const entries = useOutboxEntries().filter((e) => e.userId === user)
  const online = useOnline()
  const needsSignIn = useOutboxNeedsSignIn()
  return (
    <SyncStatus
      entries={entries}
      online={online}
      needsSignIn={needsSignIn}
      onRetry={(seq) => void practiceOutbox.retry(seq)}
      onDiscard={(seq) => void practiceOutbox.discard(seq)}
    />
  )
}
