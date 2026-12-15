import { Button, Group, Popover, Stack, Text } from '@mantine/core'
import { warningColor, warningTextColor } from '../colors'
import { OfflineIcon, PendingSyncIcon, SyncFailedIcon } from '../icons'
import type { OutboxEntry, OutboxOp } from '../lib/outbox/types'
import { StatusMark } from './StatusMark'

const opLabels: Record<OutboxOp, string> = {
  'session.create': 'Started a session',
  'session.end': 'Ended a session',
  'session.pause': 'Paused a session',
  'session.resume': 'Resumed a session',
  'session.update': 'Changed a session',
  'log.create': 'Logged a run',
  'log.update': 'Corrected a log',
  'log.delete': 'Deleted a log',
}

/** What a write was, in words, and when the user did it. */
const describeEntry = (entry: OutboxEntry) =>
  `${opLabels[entry.op]}, ${new Date(entry.createdAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}`

/**
 * The header's account of practice writes not on the server yet (ADR 0004):
 * nothing when everything is synced, the number waiting when offline or
 * sending, a warning when the server refused a write. Opens a panel listing
 * the refused ones, each with Retry and Discard (a session's writes are
 * discarded together), and "Log in to sync" after the sign-in expired.
 * Connected to the outbox by `SyncIndicator`.
 */
export function SyncStatus({
  entries,
  online,
  needsSignIn,
  onRetry,
  onDiscard,
}: {
  entries: readonly OutboxEntry[]
  online: boolean
  needsSignIn: boolean
  onRetry: (seq: number) => void
  onDiscard: (seq: number) => void
}) {
  const parked = entries.filter((e) => e.state === 'parked')
  const pending = entries.length - parked.length
  if (entries.length === 0 && online) return null

  const refused = parked.length > 0
  const label = refused
    ? `${parked.length} ${parked.length === 1 ? 'write was' : 'writes were'} refused`
    : needsSignIn
      ? 'Log in to sync'
      : online
        ? `${pending} to sync`
        : `Offline${pending > 0 ? `, ${pending} to sync` : ''}`
  const Icon = refused ? SyncFailedIcon : online ? PendingSyncIcon : OfflineIcon

  return (
    <Popover width={320} position="bottom-end">
      <Popover.Target>
        <Button
          variant="light"
          size="compact-sm"
          color={refused ? warningColor : undefined}
          c={refused ? warningTextColor : undefined}
          leftSection={<Icon size={16} />}
          aria-label={`Sync: ${label}`}
        >
          <Text component="span" size="xs" visibleFrom="sm">
            {label}
          </Text>
        </Button>
      </Popover.Target>
      <Popover.Dropdown aria-label="Sync status">
        <Stack gap="xs">
          {!online ? (
            <Text size="sm">
              You are offline. {pending > 0 ? `${pending} to sync when you are back. ` : ''}
              Your practice is kept on this device until then.
            </Text>
          ) : null}
          {needsSignIn ? (
            <Text size="sm">
              Your sign-in expired. Log in again to sync; nothing is lost in the meantime.
            </Text>
          ) : null}
          {online && !needsSignIn && !refused ? (
            <Text size="sm">{pending} to sync. They go out in a moment.</Text>
          ) : null}
          {parked.map((entry) => (
            <Stack key={entry.seq} gap={4}>
              <Group gap={6} wrap="nowrap" align="flex-start">
                <StatusMark icon={SyncFailedIcon} color={warningColor}>
                  Not synced
                </StatusMark>
                <Text size="sm">{describeEntry(entry)}</Text>
              </Group>
              <Text size="xs" c={warningTextColor}>
                {entry.error?.detail}
              </Text>
              <Group gap="xs">
                <Button size="compact-xs" variant="light" onClick={() => onRetry(entry.seq)}>
                  Retry
                </Button>
                <Button
                  size="compact-xs"
                  variant="subtle"
                  color={warningColor}
                  onClick={() => onDiscard(entry.seq)}
                >
                  Discard
                </Button>
              </Group>
            </Stack>
          ))}
          {refused ? (
            <Text size="xs" c="dimmed">
              Discarding drops this write and the rest of its session&apos;s waiting writes.
            </Text>
          ) : null}
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}
