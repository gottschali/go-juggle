import { Alert, Button, Group, Modal, Stack, Text } from '@mantine/core'
import { DateTimePicker } from '@mantine/dates'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { errorMessage } from '../api/auth'
import { endPracticeSession, practiceQueries } from '../api/practice'
import type { PracticeSession } from '../api/types'
import { invalidateSessionEnd } from '../lib/invalidate'
import { fromLocalInput, sessionTimesProblem, toLocalInput } from '../lib/practiceSession'
import { dangerColor, warningColor } from '../colors'

interface EndSessionDialogProps {
  session: PracticeSession
  /** The end time offered to start with. */
  suggestedEnd: Date
  opened: boolean
  onClose: () => void
  /** Called once the session has ended. */
  onEnded?: () => void
  /** Label of the confirm button, e.g. "End and start a new one". */
  confirmLabel?: string
}

/** Asks when a forgotten session ended, starting from a guess, and ends it then. */
export function EndSessionDialog({
  session,
  suggestedEnd,
  opened,
  onClose,
  onEnded,
  confirmLabel = 'End session',
}: EndSessionDialogProps) {
  const queryClient = useQueryClient()
  const [end, setEnd] = useState(() => toLocalInput(suggestedEnd.toISOString()))
  const [error, setError] = useState<string | null>(null)
  const problem = sessionTimesProblem(new Date(session.startedAt), fromLocalInput(end))
  const started = new Date(session.startedAt).toLocaleString([], {
    dateStyle: 'full',
    timeStyle: 'short',
  })

  const save = useMutation({
    mutationFn: () => endPracticeSession(session.id, fromLocalInput(end).toISOString()),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: practiceQueries.sessions().queryKey })
      invalidateSessionEnd(queryClient)
      onClose()
      onEnded?.()
    },
    onError: async (err) => setError(await errorMessage(err)),
  })

  return (
    <Modal opened={opened} onClose={onClose} title="When did your session end?" centered>
      <Stack gap="sm">
        <Text size="sm">
          Your session from {started}
          {session.location ? ` at ${session.location}` : ''} was never ended. When did you stop
          practicing?
        </Text>
        <DateTimePicker
          label="Ended"
          minDate={new Date(session.startedAt)}
          maxDate={new Date()}
          description={
            session.pausedAt
              ? 'Suggested: when you paused it'
              : 'Suggested: half an hour after your last log, or the start'
          }
          value={end}
          onChange={(v) => setEnd(v ?? '')}
          data-autofocus
        />
        {problem ? (
          <Alert color={warningColor} p="xs">
            <Text size="xs">{problem}</Text>
          </Alert>
        ) : null}
        {error ? (
          <Alert color={dangerColor} p="xs" title="Could not end the session">
            <Text size="xs">{error}</Text>
          </Alert>
        ) : null}
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={() => save.mutate()}
            loading={save.isPending}
            disabled={problem !== null}
          >
            {confirmLabel}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
