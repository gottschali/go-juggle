import { Button, Group, Modal, NumberInput, Stack, Text, TextInput } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { ErrorAlert } from './ErrorAlert'
import { practiceQueries, updatePracticeLog } from '../api/practice'
import { trickQueries } from '../api/tricks'
import type { PracticeLog } from '../api/types'
import { propLabels, type PropKind } from '../lib/props'
import { PropSelect } from './PropPicker'
import { invalidatePracticeData } from '../lib/invalidate'
import { fromLocalInput, toLocalInput } from '../lib/practiceSession'
import { DurationInput } from './DurationInput'
import { useTranslation } from 'react-i18next'
import { noun } from '../lib/noun'
import { failedText } from '../lib/translationText'

/**
 * Corrects one log: the value, the prop and when it was practiced. For fixing a
 * typo and for entering practice from a paper notebook, not a second way
 * to log: the trick, the metric and the session stay as they are.
 */
export function EditLogModal({
  log,
  opened,
  onClose,
}: {
  log: PracticeLog
  opened: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [value, setValue] = useState<number | ''>(log.maxValue ?? '')
  // A catches log may carry the time of its run too (#203); clearing it
  // leaves a log of catches alone.
  const [seconds, setSeconds] = useState<number | ''>(log.durationSeconds ?? '')
  const [at, setAt] = useState(toLocalInput(log.performedAt))
  const [prop, setProp] = useState<PropKind | null>(log.prop)
  // A log that names no prop counts as its trick's.
  const trickProp = useQuery(trickQueries.detail(log.trickId)).data?.prop ?? null

  const save = useMutation({
    mutationFn: () => {
      const read = Number(value)
      // A single observation keeps sum = max = min: with one attempt they
      // are the same reading. A pre-aggregated row keeps its own totals.
      const single = log.attempts === 1
      return updatePracticeLog(log.id, {
        attempts: log.attempts,
        sumValue: single ? read : (log.sumValue ?? undefined),
        maxValue: read,
        minValue: single ? read : (log.minValue ?? undefined),
        performedAt: fromLocalInput(at).toISOString(),
        durationSeconds: log.metric === 'catches' && seconds !== '' ? seconds : undefined,
        prop: prop ?? undefined,
      })
    },
    onSuccess: () => {
      if (log.sessionId)
        queryClient.invalidateQueries({
          queryKey: practiceQueries.sessionLogs(log.sessionId).queryKey,
        })
      invalidatePracticeData(queryClient, log.trickId)
      onClose()
    },
    meta: { showsError: true },
  })

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={t('common.editNoun', { noun: noun('log', 1) })}
      size="sm"
    >
      <Stack gap="xs">
        {log.metric === 'duration' ? (
          <DurationInput
            value={value}
            onChange={setValue}
            label={t('practice.duration')}
            size="xs"
          />
        ) : (
          <>
            <NumberInput
              size="xs"
              label={t('common.catches')}
              min={0}
              value={value}
              onChange={(v) => setValue(v === '' ? '' : Number(v))}
            />
            <DurationInput
              value={seconds}
              onChange={setSeconds}
              label={t('common.time')}
              description={t('practice.howLongRun')}
              size="xs"
            />
          </>
        )}
        <PropSelect
          value={prop}
          onChange={setProp}
          placeholder={trickProp ? propLabels[trickProp] : t('profile.stats.unspecified')}
          size="xs"
        />
        <TextInput
          type="datetime-local"
          size="xs"
          label={t('practice.practiced')}
          value={at}
          onChange={(e) => setAt(e.currentTarget.value)}
        />
        {log.sessionId ? (
          <Text size="xs" c="dimmed">
            {t('practice.logBelongsSession')}
          </Text>
        ) : null}
        <ErrorAlert error={save.error} title={failedText('save')} compact />
        <Group gap="xs" justify="flex-end">
          <Button size="xs" variant="subtle" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            size="xs"
            onClick={() => save.mutate()}
            loading={save.isPending}
            disabled={value === '' || at === ''}
          >
            {t('common.save')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
