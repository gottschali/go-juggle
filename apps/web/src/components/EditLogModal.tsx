import { Alert, Button, Group, Modal, NumberInput, Stack, Text, TextInput } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { errorMessage } from '../api/auth'
import { practiceQueries, updatePracticeLog } from '../api/practice'
import type { PracticeLog } from '../api/types'
import { dangerColor } from '../colors'
import { invalidatePracticeData } from '../lib/invalidate'
import { fromLocalInput, toLocalInput } from '../lib/practiceSession'
import { DurationInput } from './DurationInput'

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
  const queryClient = useQueryClient()
  const [value, setValue] = useState<number | ''>(log.maxValue ?? '')
  // A catches log may carry the time of its run too (#203); clearing it
  // leaves a log of catches alone.
  const [seconds, setSeconds] = useState<number | ''>(log.durationSeconds ?? '')
  const [at, setAt] = useState(toLocalInput(log.performedAt))
  const [error, setError] = useState<string | null>(null)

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
      setError(null)
      onClose()
    },
    onError: async (err) => setError(await errorMessage(err)),
  })

  return (
    <Modal opened={opened} onClose={onClose} title="Edit log" size="sm">
      <Stack gap="xs">
        {log.metric === 'duration' ? (
          <DurationInput value={value} onChange={setValue} label="Duration" size="xs" />
        ) : (
          <>
            <NumberInput
              size="xs"
              label="Catches"
              min={0}
              value={value}
              onChange={(v) => setValue(v === '' ? '' : Number(v))}
            />
            <DurationInput
              value={seconds}
              onChange={setSeconds}
              label="Time"
              description="How long the run took, if you timed it"
              size="xs"
            />
          </>
        )}
        <TextInput
          type="datetime-local"
          size="xs"
          label="Practiced"
          value={at}
          onChange={(e) => setAt(e.currentTarget.value)}
        />
        {log.sessionId ? (
          <Text size="xs" c="dimmed">
            This log belongs to a session, which keeps its own times.
          </Text>
        ) : null}
        {error ? (
          <Alert color={dangerColor} p="xs" title="Could not save">
            <Text size="xs">{error}</Text>
          </Alert>
        ) : null}
        <Group gap="xs" justify="flex-end">
          <Button size="xs" variant="subtle" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="xs"
            onClick={() => save.mutate()}
            loading={save.isPending}
            disabled={value === '' || at === ''}
          >
            Save
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
