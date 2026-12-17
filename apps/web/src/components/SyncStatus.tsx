import { Button, Group, Popover, Stack, Text } from '@mantine/core'
import { warningColor, warningTextColor } from '../colors'
import { OfflineIcon, PendingSyncIcon, SyncFailedIcon } from '../icons'
import type { OutboxEntry, OutboxOp } from '../lib/outbox/types'
import { StatusMark } from './StatusMark'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'

const opLabels: Record<OutboxOp, string> = {
  get 'session.create'() {
    return i18next.t('sync.startedASession', 'Started a session')
  },
  get 'session.end'() {
    return i18next.t('sync.endedASession', 'Ended a session')
  },
  get 'session.pause'() {
    return i18next.t('sync.pausedASession', 'Paused a session')
  },
  get 'session.resume'() {
    return i18next.t('sync.resumedASession', 'Resumed a session')
  },
  get 'session.update'() {
    return i18next.t('sync.changedASession', 'Changed a session')
  },
  get 'log.create'() {
    return i18next.t('sync.loggedARun', 'Logged a run')
  },
  get 'log.update'() {
    return i18next.t('sync.correctedALog', 'Corrected a log')
  },
  get 'log.delete'() {
    return i18next.t('sync.deletedALog', 'Deleted a log')
  },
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
  const { t } = useTranslation()
  const parked = entries.filter((e) => e.state === 'parked')
  const pending = entries.length - parked.length
  if (entries.length === 0 && online) return null

  const refused = parked.length > 0
  const label = refused
    ? t('shared.countWritesWereRefused', {
        defaultValue_one: '{{count}} write was refused',
        defaultValue_other: '{{count}} writes were refused',
        count: parked.length,
      })
    : needsSignIn
      ? t('sync.logInToSync', 'Log in to sync')
      : online
        ? t('sync.pendingToSync', '{{pending}} to sync', { pending })
        : pending > 0
          ? t('sync.offlinePendingToSync', 'Offline, {{pending}} to sync', { pending })
          : t('sync.offline', 'Offline')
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
          aria-label={t('sync.syncLabel', 'Sync: {{label}}', { label })}
        >
          <Text component="span" size="xs" visibleFrom="sm">
            {label}
          </Text>
        </Button>
      </Popover.Target>
      <Popover.Dropdown aria-label={t('sync.syncStatus', 'Sync status')}>
        <Stack gap="xs">
          {!online ? (
            <Text size="sm">
              {pending > 0
                ? t(
                    'sync.offlineWithPendingChanges',
                    'You are offline. {{pending}} changes will sync when you are back. Your practice is kept on this device until then.',
                    { pending },
                  )
                : t(
                    'sync.offlineWithNoPendingChanges',
                    'You are offline. Your practice is kept on this device until then.',
                  )}
            </Text>
          ) : null}
          {needsSignIn ? (
            <Text size="sm">
              {t(
                'sync.signInExpiredLogInToSync',
                'Your sign-in expired. Log in again to sync; nothing is lost in the meantime.',
              )}
            </Text>
          ) : null}
          {online && !needsSignIn && !refused ? (
            <Text size="sm">
              {t('sync.pendingWritesSyncSoon', '{{pending}} to sync. They go out in a moment.', {
                pending,
              })}
            </Text>
          ) : null}
          {parked.map((entry) => (
            <Stack key={entry.seq} gap={4}>
              <Group gap={6} wrap="nowrap" align="flex-start">
                <StatusMark icon={SyncFailedIcon} color={warningColor}>
                  {t('sync.notSynced', 'Not synced')}
                </StatusMark>
                <Text size="sm">{describeEntry(entry)}</Text>
              </Group>
              <Text size="xs" c={warningTextColor}>
                {entry.error?.detail}
              </Text>
              <Group gap="xs">
                <Button size="compact-xs" variant="light" onClick={() => onRetry(entry.seq)}>
                  {t('shared.retry', 'Retry')}
                </Button>
                <Button
                  size="compact-xs"
                  variant="subtle"
                  color={warningColor}
                  onClick={() => onDiscard(entry.seq)}
                >
                  {t('shared.discard', 'Discard')}
                </Button>
              </Group>
            </Stack>
          ))}
          {refused ? (
            <Text size="xs" c="dimmed">
              {t(
                'sync.discardSessionWritesWarning',
                "Discarding drops this write and the rest of its session's waiting writes.",
              )}
            </Text>
          ) : null}
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}
