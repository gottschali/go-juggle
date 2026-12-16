import { Text, Tooltip } from '@mantine/core'
import { warningTextColor } from '../colors'
import { PendingSyncIcon, SyncFailedIcon } from '../icons'
import { useUnsynced } from '../hooks/useOutboxEntries'
import { useTranslation } from 'react-i18next'

/**
 * A small icon beside a session or log that is only on this device so far:
 * "not synced yet", or a warning when the server refused it. Nothing once it
 * is on the server.
 */
export function UnsyncedMark({ id }: { id: string }) {
  const { t } = useTranslation()
  const unsynced = useUnsynced()
  if (!unsynced.has(id)) return null
  const failed = unsynced.failed(id)
  const label = failed
    ? t('ui.refusedByTheServerSeeTheSyncStatus', 'Refused by the server, see the sync status')
    : t('ui.notSyncedYet', 'Not synced yet')
  const Icon = failed ? SyncFailedIcon : PendingSyncIcon
  return (
    <Tooltip label={label}>
      <Text
        component="span"
        c={failed ? warningTextColor : 'dimmed'}
        role="img"
        aria-label={label}
        display="inline-flex"
      >
        <Icon size={14} />
      </Text>
    </Tooltip>
  )
}
