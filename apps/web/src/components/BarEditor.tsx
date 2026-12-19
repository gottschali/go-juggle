import {
  Button,
  Checkbox,
  Chip,
  Group,
  SegmentedControl,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core'
import { PropSelect } from './PropPicker'
import type { PropKind } from '../lib/props'
import { useState } from 'react'
import { AlarmIcon, BarIcon } from '../icons'
import type { Bar, CriterionStat, Comparator, Metric } from '../api/types'
import { barExact, barSummary, canRing, isLimit, statOptions, type BarPreset } from '../lib/bar'
import { isOneSided, type HandRequirement } from '../lib/handSide'
import { accentColor, limitColor, neutralColor } from '../colors'
import { HandRequirementPicker } from './HandSide'
import { ErrorAlert } from './ErrorAlert'
import { MetricValueInput } from './MetricValueInput'
import { StatusMark } from './StatusMark'
import { useTranslation } from 'react-i18next'
import { listParts, withColon } from '../lib/translationText'
import { noun } from '../lib/noun'

/**
 * A bar as the bar icon and what it asks for, with the stored form in a
 * tooltip: in the limit colour for a budget, the accent for an entry's own.
 */
export function BarMark({ bar, fromOverride = false }: { bar: Bar; fromOverride?: boolean }) {
  const { t } = useTranslation()
  const limit = isLimit(bar)
  return (
    <StatusMark
      icon={BarIcon}
      color={limit ? limitColor : fromOverride ? accentColor : undefined}
      tooltip={
        withColon(t('practice.bar.bar')) +
        ` ${listParts([barExact(bar), fromOverride && t('practice.bar.entryOwn')])}`
      }
    >
      {barSummary(bar, { compact: true })}
    </StatusMark>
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
  const { t } = useTranslation()
  const start = value ?? DEFAULT_BAR
  const [metric, setMetric] = useState<Metric>(start.metric)
  const [target, setTarget] = useState<number | ''>(start.target)
  const [stat, setStat] = useState<CriterionStat>(start.stat)
  const [comparator, setComparator] = useState<Comparator>(withLimit ? start.comparator : 'gte')
  const [side, setSide] = useState<HandRequirement | ''>(start.side ?? '')
  const [prop, setProp] = useState<PropKind | null>(start.prop ?? null)
  const [alarm, setAlarm] = useState(savedAlarm)

  const draft: Bar = {
    metric,
    stat,
    comparator,
    target: Number(target),
    side: side || undefined,
    prop: prop ?? undefined,
  }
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
    setProp(preset.prop ?? null)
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
        {isOneSided(siteswap) ? <HandRequirementPicker value={side} onChange={setSide} /> : null}
        <PropSelect value={prop} onChange={setProp} label={null} size="xs" />
      </Group>

      <Stack gap={2}>
        <SegmentedControl
          size="xs"
          aria-label={noun('statistic', 1, 'title')}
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
            aria-label={t('practice.bar.targetLimit')}
            value={comparator}
            onChange={(v) => setComparator(v as Comparator)}
            data={[
              { value: 'gte', label: t('common.target') },
              { value: 'lte', label: t('practice.bar.limit') },
            ]}
          />
          <Text size="xs" c="dimmed">
            {comparator === 'gte'
              ? t('practice.bar.openUntilSession')
              : t('practice.bar.budgetRespectedUntil')}
          </Text>
        </Stack>
      ) : null}

      {withAlarm ? (
        <Tooltip
          label={rings ? t('common.ringWhenTimeUp') : t('practice.bar.alarmsAvailableTotal')}
        >
          <Checkbox
            size="xs"
            label={
              <Group gap={4} wrap="nowrap">
                <AlarmIcon size={12} />
                <Text size="xs">{t('practice.bar.ringWhenCrossed')}</Text>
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
