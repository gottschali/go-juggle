import { Tooltip } from '@mantine/core'
import { milestoneColor } from '../colors'
import { MilestoneIcon } from '../icons'
import { useTranslation } from 'react-i18next'

/** The trophy beside a goal that is a milestone, wherever goals are listed. */
export function MilestoneMark({ size = 14 }: { size?: number }) {
  const { t } = useTranslation()
  return (
    <Tooltip label={t('shared.milestone', 'Milestone')}>
      <MilestoneIcon
        size={size}
        weight="fill"
        color={milestoneColor}
        role="img"
        aria-label={t('shared.milestone', 'Milestone')}
        style={{ flexShrink: 0 }}
      />
    </Tooltip>
  )
}
