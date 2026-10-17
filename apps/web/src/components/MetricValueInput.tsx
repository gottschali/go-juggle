import {
  ActionIcon,
  Center,
  NumberInput,
  Text,
  TextInput,
  Tooltip,
  UnstyledButton,
  VisuallyHidden,
} from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { siteswapQueries } from '../api/siteswap'
import type { Metric } from '../api/types'
import { dangerColor } from '../colors'
import { CatchesIcon, DurationIcon, RemoveIcon } from '../icons'
import { parseCatches } from '../lib/rounds'
import { DurationInput } from './DurationInput'
import { DurationTimer } from './DurationTimer'
import { MetricToggle } from './MetricToggle'
import classes from './MetricValueInput.module.css'

interface MetricValueInputProps {
  metric: Metric
  onMetricChange: (metric: Metric) => void
  /** Catches, or a duration in seconds; '' for none. */
  value: number | ''
  onValueChange: (value: number | '') => void
  /** The trick's siteswap, so catches can be entered as rounds of it ("12r"). */
  siteswap?: string | null
  /**
   * The value counts attempts rather than measuring one. The metric still
   * says what each attempt was measured in, but the number beside it is a
   * plain count: it is neither read as rounds of the pattern nor typed as
   * a duration.
   */
  asCount?: boolean
}

/**
 * Catches, typed as a number or, given a pattern, as rounds of it: "12r"
 * for 12 rounds of 531 is 36 catches. The r button adds or drops the "r",
 * for a phone's number pad, which has no letters.
 */
function CatchesInput({
  value,
  onValueChange,
  siteswap,
}: Pick<MetricValueInputProps, 'value' | 'onValueChange' | 'siteswap'>) {
  const infoQuery = useQuery({
    ...siteswapQueries.info(siteswap ?? ''),
    enabled: Boolean(siteswap),
    staleTime: Infinity,
  })
  const perRound = infoQuery.data?.valid ? infoQuery.data.catches_per_period : undefined
  const [text, setText] = useState(value === '' ? '' : String(value))
  // The value last passed up; a different one coming down (the form reset
  // after logging, say) replaces the text.
  const [emitted, setEmitted] = useState<number | ''>(value)
  if (value !== emitted) {
    setEmitted(value)
    setText(value === '' ? '' : String(value))
  }
  const parsed = parseCatches(text, perRound)
  const change = (next: string) => {
    setText(next)
    const nextValue = parseCatches(next, perRound).value
    setEmitted(nextValue)
    onValueChange(nextValue)
  }
  const inRounds = /r\s*$/i.test(text)

  return (
    <>
      <TextInput
        size="xs"
        variant="unstyled"
        placeholder={perRound ? 'Catches or 5r' : 'Catches'}
        aria-label="Catches"
        inputMode="numeric"
        value={text}
        onChange={(e) => change(e.currentTarget.value)}
        w={perRound ? 90 : 80}
        error={Boolean(parsed.error)}
        title={parsed.error}
        rightSectionWidth={parsed.rounds !== undefined ? 44 : undefined}
        rightSection={
          parsed.rounds !== undefined ? (
            <Text size="xs" c="dimmed" style={{ whiteSpace: 'nowrap' }}>
              = {parsed.value}
            </Text>
          ) : parsed.error ? (
            <Text size="xs" c={dangerColor}>
              ?
            </Text>
          ) : null
        }
      />
      {perRound ? (
        <Tooltip
          label={`Count in rounds: one round of ${siteswap} is ${perRound} ${perRound === 1 ? 'catch' : 'catches'}`}
        >
          <UnstyledButton
            aria-label="Count in rounds"
            aria-pressed={inRounds}
            onClick={() => change(inRounds ? text.replace(/\s*r\s*$/i, '') : `${text.trim()}r`)}
            fz="xs"
            fw={inRounds ? 700 : 400}
            c={inRounds ? undefined : 'dimmed'}
            px={4}
          >
            r
          </UnstyledButton>
        </Tooltip>
      ) : null}
    </>
  )
}

/**
 * The field a value is typed into, without the toggle that says what it
 * measures: a duration as h/m/s with its stopwatch, catches as a number
 * or as rounds, a count as a plain number.
 */
function ValueField({
  metric,
  value,
  onValueChange,
  siteswap,
  asCount = false,
}: Omit<MetricValueInputProps, 'onMetricChange'>) {
  return (
    <>
      {asCount ? (
        <NumberInput
          size="xs"
          variant="unstyled"
          placeholder="Attempts"
          aria-label="Attempts"
          value={value}
          onChange={(v) => onValueChange(typeof v === 'number' ? v : '')}
          min={0}
          hideControls
          allowDecimal={false}
          w={80}
        />
      ) : metric === 'duration' ? (
        <>
          <DurationInput
            size="xs"
            variant="unstyled"
            value={value}
            onChange={onValueChange}
            aria-label="Duration"
          />
          <DurationTimer onUse={onValueChange} />
        </>
      ) : siteswap !== undefined ? (
        <CatchesInput value={value} onValueChange={onValueChange} siteswap={siteswap} />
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
    </>
  )
}

/**
 * The value of a practice log, with what it measures: the catches/duration
 * toggle and the field for it drawn as one input, so it's clear the
 * toggle says what the number means.
 */
export function MetricValueInput({
  metric,
  onMetricChange,
  value,
  onValueChange,
  siteswap,
  asCount = false,
}: MetricValueInputProps) {
  return (
    <div className={classes.box}>
      <MetricToggle
        value={metric}
        onChange={onMetricChange}
        classNames={{ root: classes.toggle, indicator: classes.indicator, label: classes.label }}
      />
      <span className={classes.divider} />
      <ValueField
        metric={metric}
        value={value}
        onValueChange={onValueChange}
        siteswap={siteswap}
        asCount={asCount}
      />
    </div>
  )
}

/**
 * The same run measured the other way too: the field for the metric the
 * main input is not set to, labelled rather than switchable, with a
 * button to drop it again. A run entered both ways is what tells us the
 * user's own catches per minute for the trick (#203), so the two logs it
 * writes carry one run id.
 */
export function SecondReadingInput({
  metric,
  value,
  onValueChange,
  onRemove,
  siteswap,
}: Omit<MetricValueInputProps, 'onMetricChange' | 'asCount'> & { onRemove: () => void }) {
  const Icon = metric === 'duration' ? DurationIcon : CatchesIcon
  const label = metric === 'duration' ? 'Duration' : 'Catches'
  return (
    <div className={classes.box}>
      <Tooltip label={`The same run as ${label.toLowerCase()}`}>
        <Center px={4} c="dimmed">
          <Icon size={14} />
          <VisuallyHidden>{label}</VisuallyHidden>
        </Center>
      </Tooltip>
      <span className={classes.divider} />
      <ValueField metric={metric} value={value} onValueChange={onValueChange} siteswap={siteswap} />
      <Tooltip label="Measure this run one way only">
        <ActionIcon size="xs" c="dimmed" aria-label="Drop the second reading" onClick={onRemove}>
          <RemoveIcon size={12} />
        </ActionIcon>
      </Tooltip>
    </div>
  )
}
