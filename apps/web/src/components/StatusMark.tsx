import { Group, Text, Tooltip, type MantineColor } from '@mantine/core'
import type { ReactNode } from 'react'
import type { Icon } from '../icons'

/**
 * A status said in a word or two beside its icon, in its colour: Done, Next
 * up, Private. What the app uses instead of a pill (`local/no-badge`); a
 * tooltip can say more.
 */
export function StatusMark({
  icon: StatusIcon,
  color,
  tooltip,
  children,
}: {
  icon?: Icon
  color?: MantineColor
  tooltip?: string
  children: ReactNode
}) {
  const mark = (
    <Group gap={4} wrap="nowrap" c={color ?? 'dimmed'} style={{ flexShrink: 0 }}>
      {StatusIcon ? <StatusIcon size={14} aria-hidden /> : null}
      <Text size="xs" fw={500} c="inherit">
        {children}
      </Text>
    </Group>
  )
  return tooltip ? (
    <Tooltip label={tooltip} multiline maw={280}>
      {mark}
    </Tooltip>
  ) : (
    mark
  )
}
