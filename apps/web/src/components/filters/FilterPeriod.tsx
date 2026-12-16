import { Chip, Group, SegmentedControl, Stack, Text } from '@mantine/core'
import { MAX_PERIOD, MIN_PERIOD, type Parity, type PeriodFilter } from '../../lib/patternFilter'
import { FilterRange } from './FilterRange'
import { useTranslation } from 'react-i18next'

interface FilterPeriodProps {
  value: PeriodFilter
  onChange: (value: PeriodFilter) => void
}

const PERIODS = Array.from({ length: MAX_PERIOD - MIN_PERIOD + 1 }, (_, i) => MIN_PERIOD + i)

/**
 * How many throws a pattern has: a range, or the specific periods to keep,
 * and either way even or odd ones only. The range is open at its top, so
 * longer patterns stay until the upper bound comes down.
 */
export function FilterPeriod({ value, onChange }: FilterPeriodProps) {
  const { t } = useTranslation()
  const set = (patch: Partial<PeriodFilter>) => onChange({ ...value, ...patch })
  return (
    <Stack gap="xs">
      <Group justify="space-between" gap="xs">
        <SegmentedControl
          size="xs"
          aria-label={t(
            'ui.periodAsARangeOrAsSpecificPeriods',
            'Period as a range or as specific periods',
          )}
          data={[
            { value: 'range', label: t('ui.range', 'Range') },
            { value: 'values', label: t('ui.specific', 'Specific') },
          ]}
          value={value.mode}
          onChange={(mode) => set({ mode: mode as PeriodFilter['mode'] })}
        />
        <SegmentedControl
          size="xs"
          aria-label={t('ui.evenOrOddPeriods', 'Even or odd periods')}
          data={[
            { value: 'any', label: t('shared.any', 'Any') },
            { value: 'even', label: t('ui.even', 'Even') },
            { value: 'odd', label: t('ui.odd', 'Odd') },
          ]}
          value={value.parity}
          onChange={(parity) => set({ parity: parity as Parity })}
        />
      </Group>
      {value.mode === 'range' ? (
        <FilterRange
          label={t('shared.period', 'Period')}
          min={MIN_PERIOD}
          max={MAX_PERIOD}
          value={value.range}
          onChange={(range) => set({ range })}
          thumbLabels={['Shortest period', 'Longest period']}
          format={(n) => (n === MAX_PERIOD ? `${n}+` : String(n))}
          description={t('ui.howManyThrowsThePatternHas', 'How many throws the pattern has.')}
        />
      ) : (
        <div>
          <Text size="sm" fw={600} mb={4} lh={1.3}>
            {t('shared.period', 'Period')}
          </Text>
          <Chip.Group
            multiple
            value={value.values.map(String)}
            onChange={(values) => set({ values: values.map(Number).sort((a, b) => a - b) })}
          >
            <Group gap={6}>
              {PERIODS.map((p) => (
                <Chip key={p} value={String(p)} size="xs">
                  {p}
                </Chip>
              ))}
            </Group>
          </Chip.Group>
          <Text size="xs" c="dimmed" mt={4}>
            {t(
              'ui.thePeriodsToKeepNonePickedKeepsThemAll',
              'The periods to keep; none picked keeps them all.',
            )}
          </Text>
        </div>
      )}
    </Stack>
  )
}
