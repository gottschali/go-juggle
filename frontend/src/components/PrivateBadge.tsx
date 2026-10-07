import { Badge, Tooltip } from '@mantine/core'
import { PrivateIcon } from '../icons'
import { neutralColor } from '../colors'

/** Marks something only its owner can see: a private list, the user's own notes on a trick. */
export function PrivateBadge({ tooltip }: { tooltip?: string }) {
  const badge = (
    <Badge variant="light" color={neutralColor} leftSection={<PrivateIcon size={10} />}>
      Private
    </Badge>
  )
  return tooltip ? <Tooltip label={tooltip}>{badge}</Tooltip> : badge
}
