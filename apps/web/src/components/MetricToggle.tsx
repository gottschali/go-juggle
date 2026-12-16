import {
  Center,
  SegmentedControl,
  Tooltip,
  VisuallyHidden,
  type SegmentedControlProps,
} from '@mantine/core'
import { CatchesIcon, DurationIcon } from '../icons'
import type { Metric } from '../api/types'
import i18next from 'i18next'

const metrics: { value: Metric; label: string; Icon: typeof CatchesIcon }[] = [
  {
    value: 'catches',
    get label() {
      return i18next.t('shared.catchesLabel', 'Catches')
    },
    Icon: CatchesIcon,
  },
  {
    value: 'duration',
    get label() {
      return i18next.t('shared.duration', 'Duration')
    },
    Icon: DurationIcon,
  },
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
          <Tooltip label={label}>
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
