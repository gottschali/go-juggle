import {
  Badge,
  Button,
  Checkbox,
  Chip,
  Group,
  SegmentedControl,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core'
import { useState } from 'react'
import { AlarmIcon, BarIcon } from '../icons'
import type { Bar, CriterionStat, Comparator, Metric } from '../api/types'
import { barExact, barSummary, canRing, isLimit, statOptions, type BarPreset } from '../lib/bar'
import { isOneSided, type HandSide } from '../lib/handSide'
import { limitColor, neutralColor } from '../colors'
import { HandSidePicker } from './HandSide'
import { ErrorAlert } from './ErrorAlert'
import { MetricValueInput } from './MetricValueInput'

/** A bar as a badge: what it asks for, with the stored form in a tooltip. */
export function BarBadge({
  bar,
  fromOverride = false,
  withText = true,
}: {
  bar: Bar
  fromOverride?: boolean
  /**
   * False leaves the bar to its icon, for a row that already says what
   * the bar asks for (a plan entry's progress reads "63 of 50 c."). The
   * text is still in the tooltip.
   */
  withText?: boolean
}) {
  const limit = isLimit(bar)
  const own = fromOverride ? ", this entry's own" : ''
  return (
    <Tooltip
      label={withText ? `${barExact(bar)}${own}` : `${barSummary(bar)} (${barExact(bar)})${own}`}
    >
      <Badge
        size="sm"
        variant={fromOverride ? 'filled' : 'light'}
        color={limit ? limitColor : undefined}
        leftSection={<BarIcon size={11} />}
        style={{ textTransform: 'none' }}
        aria-label={`Bar: ${barSummary(bar)}`}
      >
        {withText ? barSummary(bar, { compact: true }) : ''}
      </Badge>
    </Tooltip>
  )
}

interface BarEditorProps {
  /** The bar being edited, or null to start a new one. */
  value: Bar | null
  /** The trick's pattern, so catches can be typed as rounds of it and a one-sided pattern offers a side. */
  siteswap?: string | null
  /** Offer the alarm: only a plan or template entry can ring, a trick's criterion cannot. */
  withAlarm?: boolean
  alarm?: boolean
  onSave: (bar: Bar, alarm: boolean) => void
  /** Removes the bar: clears an entry's override, or deletes the trick's criterion. */
  onClear?: () => void
  clearLabel?: string
  saveLabel?: string
  pending?: boolean
  /** The save's failure (its mutation's `error`), shown above the buttons. */
  error?: unknown
  /** One-tap bars offered above the fields, e.g. a flash or a qualify. */
  presets?: BarPreset[]
  /**
   * Offer a limit as well as a target. A plan entry can cap a trick; the
   * review bar a session is graded against is always a target to reach.
   */
  withLimit?: boolean
}

const DEFAULT_BAR: Bar = { metric: 'catches', stat: 'best', comparator: 'gte', target: 50 }

/**
 * The form for a bar: what counts as having practiced a trick. The four
 * stored columns, in the order they read: how much (the metric and the
 * target), of what statistic over the session, as a target to reach or a
 * limit to stay under, and on which hand.
 */
export function BarEditor({
  value,
  siteswap,
  withAlarm = false,
  alarm: savedAlarm = false,
  onSave,
  onClear,
  clearLabel = 'Remove',
  saveLabel = 'Save',
  pending = false,
  error = null,
  presets = [],
  withLimit = true,
}: BarEditorProps) {
  const start = value ?? DEFAULT_BAR
  const [metric, setMetric] = useState<Metric>(start.metric)
  const [target, setTarget] = useState<number | ''>(start.target)
  const [stat, setStat] = useState<CriterionStat>(start.stat)
  const [comparator, setComparator] = useState<Comparator>(withLimit ? start.comparator : 'gte')
  const [side, setSide] = useState<HandSide | ''>(start.side ?? '')
  const [alarm, setAlarm] = useState(savedAlarm)

  const draft: Bar = { metric, stat, comparator, target: Number(target), side: side || undefined }
  // The server rejects the alarm on anything but a total-duration bar,
  // so switching away from one drops it rather than failing on save.
  const rings = canRing(draft)
  const chosen = statOptions.find((o) => o.value === stat)

  const apply = (preset: Bar) => {
    setMetric(preset.metric)
    setTarget(preset.target)
    setStat(preset.stat)
    setComparator(preset.comparator)
    setSide(preset.side ?? '')
  }

  return (
    <Stack gap="xs">
      {presets.length > 0 ? (
        <Group gap={6}>
          {presets.map((p) => (
            <Chip key={p.id} size="xs" checked={false} onChange={() => apply(p.bar)}>
              {p.label}
            </Chip>
          ))}
        </Group>
      ) : null}

      <Group gap="xs" wrap="wrap" align="center">
        <MetricValueInput
          metric={metric}
          onMetricChange={setMetric}
          value={target}
          onValueChange={setTarget}
          siteswap={siteswap ?? null}
          asCount={stat === 'count'}
        />
        {isOneSided(siteswap) ? (
          <HandSidePicker value={side} onChange={setSide} anyLabel="Either" />
        ) : null}
      </Group>

      <Stack gap={2}>
        <SegmentedControl
          size="xs"
          aria-label="Statistic"
          value={stat}
          onChange={(v) => setStat(v as CriterionStat)}
          data={statOptions.map((o) => ({ value: o.value, label: o.label }))}
        />
        {chosen ? (
          <Text size="xs" c="dimmed">
            {chosen.description}
          </Text>
        ) : null}
      </Stack>

      {withLimit ? (
        <Stack gap={2}>
          <SegmentedControl
            size="xs"
            aria-label="Target or limit"
            value={comparator}
            onChange={(v) => setComparator(v as Comparator)}
            data={[
              { value: 'gte', label: 'Target' },
              { value: 'lte', label: 'Limit' },
            ]}
          />
          <Text size="xs" c="dimmed">
            {comparator === 'gte'
              ? 'Open until the session reaches it, then ticked off.'
              : 'A budget: respected until it is crossed, and never ticked off.'}
          </Text>
        </Stack>
      ) : null}

      {withAlarm ? (
        <Tooltip
          label={
            rings
              ? 'Ring when the time is up'
              : 'Only a total duration can ring: it is the one bar the clock can predict'
          }
        >
          <Checkbox
            size="xs"
            label={
              <Group gap={4} wrap="nowrap">
                <AlarmIcon size={12} />
                <Text size="xs">Ring when crossed</Text>
              </Group>
            }
            checked={alarm && rings}
            disabled={!rings}
            onChange={(e) => setAlarm(e.currentTarget.checked)}
          />
        </Tooltip>
      ) : null}

      {target !== '' && Number(target) > 0 ? (
        <Text size="xs" c="dimmed">
          {barSummary(draft)}
        </Text>
      ) : null}

      <ErrorAlert error={error} compact />

      <Group gap="xs" justify="flex-end">
        {onClear && value ? (
          <Button
            size="xs"
            variant="subtle"
            color={neutralColor}
            onClick={onClear}
            disabled={pending}
          >
            {clearLabel}
          </Button>
        ) : null}
        <Button
          size="xs"
          onClick={() => onSave(draft, alarm && rings)}
          loading={pending}
          disabled={target === '' || Number(target) <= 0}
        >
          {saveLabel}
        </Button>
      </Group>
    </Stack>
  )
}
