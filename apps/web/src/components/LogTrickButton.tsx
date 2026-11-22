import { ActionIcon, Tooltip } from '@mantine/core'
import { CatchesIcon } from '../icons'

/**
 * Asks the page's log form to take up a trick: it is picked there and the
 * cursor goes in its value field, so a run is logged where the other logs are
 * rather than in a form of its own on every row. The page owns that form and
 * answers `onLog` (see `LogPracticeForm`'s `prefill`).
 */
export function LogTrickButton({ trickName, onLog }: { trickName: string; onLog: () => void }) {
  return (
    <Tooltip label={`Log ${trickName} below`}>
      <ActionIcon size="sm" aria-label={`Log ${trickName}`} onClick={onLog}>
        <CatchesIcon size={14} />
      </ActionIcon>
    </Tooltip>
  )
}
