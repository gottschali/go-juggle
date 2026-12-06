import {
  Fieldset,
  Group,
  NativeSelect,
  NumberInput,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from '@mantine/core'
import {
  reversedPracticeDates,
  reversedRecordRange,
  type PracticeFilterFields as PracticeFields,
} from '../../lib/practiceFilter'
import { HandSidePicker } from '../HandSide'
import { MetricToggle } from '../MetricToggle'

const defaultRecord: NonNullable<PracticeFields['record']> = { metric: 'catches' }

/** Personal best and practice-history fields for an authenticated trick library. */
export function PracticeFilterFields({
  value: { record = defaultRecord, practiced },
  onChange,
}: {
  value: PracticeFields
  onChange: (value: PracticeFields) => void
}) {
  const units = record.metric === 'duration' ? 'seconds' : 'catches'

  return (
    <Fieldset legend="Practice" miw={0}>
      <Stack gap="xs">
        <Group justify="space-between" gap="xs">
          <Text size="sm" fw={500}>
            Personal best
          </Text>
          <Group gap="xs">
            <MetricToggle
              value={record.metric}
              onChange={(metric) => {
                if (metric !== record.metric)
                  onChange({ record: { metric, side: record.side }, practiced })
              }}
            />
            <HandSidePicker
              value={record.side ?? ''}
              onChange={(side) =>
                onChange({ record: { ...record, side: side || undefined }, practiced })
              }
            />
          </Group>
        </Group>
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <NumberInput
            label={`Minimum ${units}`}
            value={record.min ?? ''}
            allowNegative={false}
            allowDecimal={record.metric === 'duration'}
            onChange={(min) => onChange({ record: { ...record, min }, practiced })}
          />
          <NumberInput
            label={`Maximum ${units}`}
            value={record.max ?? ''}
            allowNegative={false}
            allowDecimal={record.metric === 'duration'}
            error={reversedRecordRange(record) ? 'Maximum must be at least the minimum' : undefined}
            onChange={(max) => onChange({ record: { ...record, max }, practiced })}
          />
        </SimpleGrid>
        <NativeSelect
          label="When practiced"
          data={[
            { value: '', label: 'Any time' },
            { value: 'during', label: 'Within dates' },
            { value: 'not-since', label: 'Not since a date' },
            { value: 'never', label: 'Never practiced' },
          ]}
          value={practiced?.mode ?? ''}
          onChange={({ currentTarget: { value: mode } }) =>
            onChange({
              record,
              practiced:
                mode === 'during' || mode === 'not-since' || mode === 'never'
                  ? { mode }
                  : undefined,
            })
          }
        />
        {practiced && practiced.mode !== 'never' ? (
          <SimpleGrid cols={{ base: 1, xs: practiced.mode === 'during' ? 2 : 1 }} spacing="xs">
            <TextInput
              type="date"
              label={practiced.mode === 'not-since' ? 'Since' : 'From'}
              value={practiced.from ?? ''}
              onChange={({ currentTarget: { value: from } }) =>
                onChange({ record, practiced: { ...practiced, from } })
              }
            />
            {practiced.mode === 'during' ? (
              <TextInput
                type="date"
                label="Through"
                value={practiced.through ?? ''}
                error={
                  reversedPracticeDates(practiced)
                    ? 'End date must be on or after the start date'
                    : undefined
                }
                onChange={({ currentTarget: { value: through } }) =>
                  onChange({ record, practiced: { ...practiced, through } })
                }
              />
            ) : null}
          </SimpleGrid>
        ) : null}
      </Stack>
    </Fieldset>
  )
}
