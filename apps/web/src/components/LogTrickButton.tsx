import { ActionIcon, Tooltip } from '@mantine/core'
import { CatchesIcon } from '../icons'
import { useTranslation } from 'react-i18next'

/**
 * Asks the page's log form to take up a trick: it is picked there and the
 * cursor goes in its value field, so a run is logged where the other logs are
 * rather than in a form of its own on every row. The page owns that form and
 * answers `onLog` (see `useLogRequest`). `size` follows the buttons beside it:
 * small in a plan row, regular in a list row with a snooze and an Up next button.
 */
export function LogTrickButton({
  trickName,
  onLog,
  size = 'sm',
}: {
  trickName: string
  onLog: () => void
  size?: 'sm' | 'md'
}) {
  const { t } = useTranslation()
  return (
    <Tooltip label={t('trick.logTrickNameBelow', 'Log {{trickName}} below', { trickName })}>
      <ActionIcon
        size={size}
        aria-label={t('trick.logTrickName', 'Log {{trickName}}', { trickName })}
        onClick={onLog}
      >
        <CatchesIcon size={size === 'sm' ? 14 : 16} />
      </ActionIcon>
    </Tooltip>
  )
}
