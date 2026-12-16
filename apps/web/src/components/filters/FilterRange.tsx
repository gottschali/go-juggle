import { Group, RangeSlider, Text } from '@mantine/core'
import type { ReactNode } from 'react'
import { accentColor } from '../../colors'
import i18next from 'i18next'

interface FilterRangeProps {
  /** What the range narrows, shown above the slider. */
  label: string
  min: number
  max: number
  /** The smallest gap between the two bounds; 0 lets them meet. */
  minRange?: number
  value: [number, number]
  onChange: (value: [number, number]) => void
  /** Renders a bound in the readout beside the label; plain numbers by default. */
  format?: (value: number) => string
  /** A note under the slider, for a bound that needs explaining. */
  description?: ReactNode
  /** 'xs' for a filter bar, 'md' (the default) for a panel or a dialog. */
  size?: 'xs' | 'md'
  /** Accessible names of the two handles; "Lowest <label>" and "Highest <label>" by default. */
  thumbLabels?: [string, string]
  /** Set by something else for now, which the description should name. */
  disabled?: boolean
}

/**
 * A two-handle range filter with its bounds spelled out beside the label:
 * the generator's height and period ranges, a trick table's difficulty and
 * period. Every range filter in the app looks and reads the same way.
 */
export function FilterRange({
  label,
  min,
  max,
  minRange = 0,
  value,
  onChange,
  format = String,
  description,
  size = 'md',
  thumbLabels = [
    i18next.t('ui.lowestLabel', 'Lowest {{label}}', { label: label.toLowerCase() }),
    i18next.t('ui.highestLabel', 'Highest {{label}}', { label: label.toLowerCase() }),
  ],
  disabled,
}: FilterRangeProps) {
  const textSize = size === 'xs' ? 'xs' : 'sm'
  return (
    <div>
      <Group justify="space-between" gap="xs" wrap="nowrap" mb={4}>
        <Text size={textSize} fw={600} style={{ lineHeight: 1.3 }}>
          {label}
        </Text>
        <Text
          size={textSize}
          fw={600}
          c={accentColor}
          style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          {disabled ? format(value[0]) : `${format(value[0])} – ${format(value[1])}`}
        </Text>
      </Group>
      <RangeSlider
        size={size === 'xs' ? 'sm' : 'md'}
        min={min}
        max={max}
        minRange={minRange}
        value={value}
        onChange={onChange}
        label={null}
        thumbFromLabel={thumbLabels[0]}
        thumbToLabel={thumbLabels[1]}
        disabled={disabled}
      />
      {description ? (
        <Text size="xs" c="dimmed" mt={2}>
          {description}
        </Text>
      ) : null}
    </div>
  )
}
