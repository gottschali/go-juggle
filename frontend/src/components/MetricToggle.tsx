import { Center, SegmentedControl, Tooltip, VisuallyHidden, type SegmentedControlProps } from '@mantine/core'
import { HashIcon } from '@phosphor-icons/react/dist/icons/Hash'
import { WatchIcon } from '@phosphor-icons/react/dist/icons/Watch'
import type { Metric } from '../api/types'

const metrics: { value: Metric; label: string; Icon: typeof HashIcon }[] = [
  { value: 'catches', label: 'Catches', Icon: HashIcon },
  { value: 'duration', label: 'Duration', Icon: WatchIcon },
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
