import { Chip, Group, SegmentedControl, Stack, Text } from '@mantine/core'
import { MAX_PERIOD, MIN_PERIOD, type Parity, type PeriodFilter } from '../../lib/patternFilter'
import { FilterRange } from './FilterRange'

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
  const set = (patch: Partial<PeriodFilter>) => onChange({ ...value, ...patch })
  return (
    <Stack gap="xs">
      <Group justify="space-between" gap="xs">
        <SegmentedControl
          size="xs"
          aria-label="Period as a range or as specific periods"
          data={[
            { value: 'range', label: 'Range' },
            { value: 'values', label: 'Specific' },
          ]}
          value={value.mode}
          onChange={(mode) => set({ mode: mode as PeriodFilter['mode'] })}
        />
        <SegmentedControl
          size="xs"
          aria-label="Even or odd periods"
          data={[
            { value: 'any', label: 'Any' },
            { value: 'even', label: 'Even' },
            { value: 'odd', label: 'Odd' },
          ]}
          value={value.parity}
          onChange={(parity) => set({ parity: parity as Parity })}
        />
      </Group>
      {value.mode === 'range' ? (
        <FilterRange
          label="Period"
          min={MIN_PERIOD}
          max={MAX_PERIOD}
          value={value.range}
          onChange={(range) => set({ range })}
          thumbLabels={['Shortest period', 'Longest period']}
          format={(n) => (n === MAX_PERIOD ? `${n}+` : String(n))}
          description="How many throws the pattern has."
        />
      ) : (
        <div>
          <Text size="sm" fw={600} mb={4} lh={1.3}>
            Period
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
            The periods to keep; none picked keeps them all.
          </Text>
        </div>
      )}
    </Stack>
  )
}
