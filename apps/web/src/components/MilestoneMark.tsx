import { Tooltip } from '@mantine/core'
import { milestoneColor } from '../colors'
import { MilestoneIcon } from '../icons'
import { useTranslation } from 'react-i18next'

/** The trophy beside a goal that is a milestone, wherever goals are listed. */
export function MilestoneMark({ size = 14 }: { size?: number }) {
  const { t } = useTranslation()
  return (
    <Tooltip label={t('common.milestone')}>
      <MilestoneIcon
        size={size}
        weight="fill"
        color={milestoneColor}
        role="img"
        aria-label={t('common.milestone')}
        style={{ flexShrink: 0 }}
      />
    </Tooltip>
  )
}
