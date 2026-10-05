import { NumberInput } from '@mantine/core'
import type { Metric } from '../api/types'
import { DurationInput } from './DurationInput'
import { MetricToggle } from './MetricToggle'
import classes from './MetricValueInput.module.css'

interface MetricValueInputProps {
  metric: Metric
  onMetricChange: (metric: Metric) => void
  /** Catches, or a duration in seconds; '' for none. */
  value: number | ''
  onValueChange: (value: number | '') => void
}

/**
 * The value of a practice log, with what it measures: the catches/duration
 * toggle and the field for it drawn as one input, so it's clear the
 * toggle says what the number means.
 */
export function MetricValueInput({ metric, onMetricChange, value, onValueChange }: MetricValueInputProps) {
  return (
    <div className={classes.box}>
      <MetricToggle
        value={metric}
        onChange={onMetricChange}
        classNames={{ root: classes.toggle, indicator: classes.indicator, label: classes.label }}
      />
      <span className={classes.divider} />
      {metric === 'duration' ? (
        <DurationInput size="xs" variant="unstyled" value={value} onChange={onValueChange} aria-label="Duration" />
      ) : (
        <NumberInput
          size="xs"
          variant="unstyled"
          placeholder="Catches"
          aria-label="Catches"
          value={value}
          onChange={(v) => onValueChange(typeof v === 'number' ? v : '')}
          min={0}
          hideControls
          allowDecimal={false}
          w={80}
        />
      )}
    </div>
  )
}
