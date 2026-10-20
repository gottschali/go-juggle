import {
  Center,
  SegmentedControl,
  Tooltip,
  VisuallyHidden,
  type SegmentedControlProps,
} from '@mantine/core'
import { CatchesIcon, DurationIcon } from '../icons'
import type { Metric } from '../api/types'

const metrics: { value: Metric; label: string; Icon: typeof CatchesIcon }[] = [
  { value: 'catches', label: 'Catches', Icon: CatchesIcon },
  { value: 'duration', label: 'Duration', Icon: DurationIcon },
]

interface MetricToggleProps {
  value: Metric
  onChange: (metric: Metric) => void
  size?: 'xs' | 'sm'
  classNames?: SegmentedControlProps['classNames']
}

/** Switches what's being logged between catches (#) and duration (a watch), named in tooltips. */
export function MetricToggle({ value, onChange, size = 'xs', classNames }: MetricToggleProps) {
  return (
    <SegmentedControl
      classNames={classNames}
      size={size}
      value={value}
      onChange={(v) => onChange(v as Metric)}
      data={metrics.map(({ value, label, Icon }) => ({
        value,
        label: (
          <Tooltip label={label} openDelay={300}>
            <Center>
              <Icon size={size === 'xs' ? 14 : 16} />
              <VisuallyHidden>{label}</VisuallyHidden>
            </Center>
          </Tooltip>
        ),
      }))}
    />
  )
}
