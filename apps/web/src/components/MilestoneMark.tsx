import { Tooltip } from '@mantine/core'
import { milestoneColor } from '../colors'
import { MilestoneIcon } from '../icons'

/** The trophy beside a goal that is a milestone, wherever goals are listed. */
export function MilestoneMark({ size = 14 }: { size?: number }) {
  return (
    <Tooltip label="Milestone">
      <MilestoneIcon
        size={size}
        weight="fill"
        color={milestoneColor}
        role="img"
        aria-label="Milestone"
        style={{ flexShrink: 0 }}
      />
    </Tooltip>
  )
}
