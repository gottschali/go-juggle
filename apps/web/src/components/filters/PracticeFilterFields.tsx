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
import { useTranslation } from 'react-i18next'

const defaultRecord: NonNullable<PracticeFields['record']> = { metric: 'catches' }

/** Personal best and practice-history fields for an authenticated trick library. */
export function PracticeFilterFields({
  value: { record = defaultRecord, practiced },
  onChange,
}: {
  value: PracticeFields
  onChange: (value: PracticeFields) => void
}) {
  const { t } = useTranslation()
  const units = record.metric === 'duration' ? 'seconds' : 'catches'

  return (
    <Fieldset legend="Practice" miw={0}>
      <Stack gap="xs">
        <Group justify="space-between" gap="xs">
          <Text size="sm" fw={500}>
            {t('filters.fields.personalBest')}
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
            label={t('filters.fields.minimumUnits', { units })}
            value={record.min ?? ''}
            allowNegative={false}
            allowDecimal={record.metric === 'duration'}
            onChange={(min) => onChange({ record: { ...record, min }, practiced })}
          />
          <NumberInput
            label={t('filters.fields.maximumUnits', { units })}
            value={record.max ?? ''}
            allowNegative={false}
            allowDecimal={record.metric === 'duration'}
            error={reversedRecordRange(record) ? t('filters.fields.maximumMustLeast') : undefined}
            onChange={(max) => onChange({ record: { ...record, max }, practiced })}
          />
        </SimpleGrid>
        <NativeSelect
          label={t('filters.fields.whenPracticed')}
          data={[
            { value: '', label: t('filters.fields.time') },
            { value: 'during', label: t('filters.fields.withinDates') },
            { value: 'not-since', label: t('filters.fields.notSinceDate') },
            { value: 'never', label: t('filters.fields.neverPracticed') },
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
              label={practiced.mode === 'not-since' ? t('filters.fields.since') : t('common.from')}
              value={practiced.from ?? ''}
              onChange={({ currentTarget: { value: from } }) =>
                onChange({ record, practiced: { ...practiced, from } })
              }
            />
            {practiced.mode === 'during' ? (
              <TextInput
                type="date"
                label={t('filters.fields.through')}
                value={practiced.through ?? ''}
                error={
                  reversedPracticeDates(practiced) ? t('filters.fields.endDateMust') : undefined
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
