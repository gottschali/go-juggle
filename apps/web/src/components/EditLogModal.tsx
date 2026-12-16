import { Button, Group, Modal, NumberInput, Stack, Text, TextInput } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { ErrorAlert } from './ErrorAlert'
import { practiceQueries, updatePracticeLog } from '../api/practice'
import type { PracticeLog } from '../api/types'
import { invalidatePracticeData } from '../lib/invalidate'
import { fromLocalInput, toLocalInput } from '../lib/practiceSession'
import { DurationInput } from './DurationInput'
import { useTranslation } from 'react-i18next'
import { entityName } from '../lib/entityName'

/**
 * Corrects one log: the value and when it was practiced. For fixing a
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
      title={t('shared.editNoun', 'Edit {{noun}}', { noun: entityName('log', 1) })}
      size="sm"
    >
      <Stack gap="xs">
        {log.metric === 'duration' ? (
          <DurationInput
            value={value}
            onChange={setValue}
            label={t('shared.duration', 'Duration')}
            size="xs"
          />
        ) : (
          <>
            <NumberInput
              size="xs"
              label={t('shared.catchesLabel', 'Catches')}
              min={0}
              value={value}
              onChange={(v) => setValue(v === '' ? '' : Number(v))}
            />
            <DurationInput
              value={seconds}
              onChange={setSeconds}
              label={t('shared.time', 'Time')}
              description={t(
                'logs.howLongTheRunTookIfYouTimedIt',
                'How long the run took, if you timed it',
              )}
              size="xs"
            />
          </>
        )}
        <TextInput
          type="datetime-local"
          size="xs"
          label={t('logs.practiced', 'Practiced')}
          value={at}
          onChange={(e) => setAt(e.currentTarget.value)}
        />
        {log.sessionId ? (
          <Text size="xs" c="dimmed">
            {t(
              'logs.thisLogBelongsToASessionWhichKeepsItsOwn',
              'This log belongs to a session, which keeps its own times.',
            )}
          </Text>
        ) : null}
        <ErrorAlert error={save.error} title={t('shared.couldNotSave', 'Could not save')} compact />
        <Group gap="xs" justify="flex-end">
          <Button size="xs" variant="subtle" onClick={onClose}>
            {t('common:cancel', 'Cancel')}
          </Button>
          <Button
            size="xs"
            onClick={() => save.mutate()}
            loading={save.isPending}
            disabled={value === '' || at === ''}
          >
            {t('common:save', 'Save')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
