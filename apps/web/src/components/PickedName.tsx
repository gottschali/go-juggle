import { Group, Text } from '@mantine/core'
import i18next from 'i18next'
import { trickLabel } from '../api/tricks'
import type { Trick } from '../api/types'
import { achievedColor, themeVar } from '../colors'
import { AchievedIcon } from '../icons'

/** A picked trick's name: checked off and dimmed, in the table and on a card. */
export function PickedName({ trick, truncate }: { trick: Trick; truncate?: boolean }) {
  return (
    <Group gap={6} wrap="nowrap" miw={0}>
      <AchievedIcon
        size={16}
        color={themeVar(achievedColor)}
        aria-label={i18next.t('common.added')}
        role="img"
        style={{ flexShrink: 0 }}
      />
      <Text size="sm" fw={500} c="dimmed" truncate={truncate}>
        {trickLabel(trick)}
      </Text>
    </Group>
  )
}
