import { Button, Group, Popover, Stack, Text } from '@mantine/core'
import { warningColor, warningTextColor } from '../colors'
import { OfflineIcon, PendingSyncIcon, SyncFailedIcon } from '../icons'
import type { OutboxEntry, OutboxOp } from '../lib/outbox/types'
import { StatusMark } from './StatusMark'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'

const opLabels: Record<OutboxOp, string> = {
  get 'session.create'() {
    return i18next.t('app.syncStatus.startedSession')
  },
  get 'session.end'() {
    return i18next.t('app.syncStatus.endedSession')
  },
  get 'session.pause'() {
    return i18next.t('app.syncStatus.pausedSession')
  },
  get 'session.resume'() {
    return i18next.t('app.syncStatus.resumedSession')
  },
  get 'session.update'() {
    return i18next.t('app.syncStatus.changedSession')
  },
  get 'log.create'() {
    return i18next.t('app.syncStatus.loggedRun')
  },
  get 'log.update'() {
    return i18next.t('app.syncStatus.correctedLog')
  },
  get 'pyramid.save'() {
    return i18next.t('app.syncStatus.practisedPyramid')
  },
  get 'log.delete'() {
    return i18next.t('app.syncStatus.deletedLog')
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
    ? t('app.syncStatus.countWritesWere', { count: parked.length })
    : needsSignIn
      ? t('app.syncStatus.logSync')
      : online
        ? t('app.syncStatus.pendingSync', { pending })
        : pending > 0
          ? t('app.syncStatus.offlinePendingSync', { pending })
          : t('app.syncStatus.offline')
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
          aria-label={t('app.syncStatus.syncLabel', { label })}
        >
          <Text component="span" size="xs" visibleFrom="sm">
            {label}
          </Text>
        </Button>
      </Popover.Target>
      <Popover.Dropdown aria-label={t('app.syncStatus.syncStatus')}>
        <Stack gap="xs">
          {!online ? (
            <Text size="sm">
              {pending > 0
                ? t('app.syncStatus.offlinePendingChanges', { pending })
                : t('app.syncStatus.offlinePracticeKept')}
            </Text>
          ) : null}
          {needsSignIn ? <Text size="sm">{t('app.syncStatus.signExpiredLog')}</Text> : null}
          {online && !needsSignIn && !refused ? (
            <Text size="sm">
              {t('app.syncStatus.pendingSyncThey', {
                pending,
              })}
            </Text>
          ) : null}
          {parked.map((entry) => (
            <Stack key={entry.seq} gap={4}>
              <Group gap={6} wrap="nowrap" align="flex-start">
                <StatusMark icon={SyncFailedIcon} color={warningColor}>
                  {t('app.syncStatus.notSynced')}
                </StatusMark>
                <Text size="sm">{describeEntry(entry)}</Text>
              </Group>
              <Text size="xs" c={warningTextColor}>
                {entry.error?.detail}
              </Text>
              <Group gap="xs">
                <Button size="compact-xs" variant="light" onClick={() => onRetry(entry.seq)}>
                  {t('common.retry')}
                </Button>
                <Button
                  size="compact-xs"
                  variant="subtle"
                  color={warningColor}
                  onClick={() => onDiscard(entry.seq)}
                >
                  {t('common.discard')}
                </Button>
              </Group>
            </Stack>
          ))}
          {refused ? (
            <Text size="xs" c="dimmed">
              {t('app.syncStatus.discardingDropsWrite')}
            </Text>
          ) : null}
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}
