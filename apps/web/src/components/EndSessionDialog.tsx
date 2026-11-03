import { Alert, Button, Group, Modal, Stack, Text, TextInput } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { ErrorAlert } from './ErrorAlert'
import { endPracticeSession, practiceQueries, outboxMutation } from '../api/practice'
import type { PracticeSession } from '../api/types'
import { invalidateSessionEnd } from '../lib/invalidate'
import { fromLocalInput, sessionTimesProblem, toLocalInput } from '../lib/practiceSession'
import { warningColor } from '../colors'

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
  const problem = sessionTimesProblem(new Date(session.startedAt), fromLocalInput(end))
  const started = new Date(session.startedAt).toLocaleString([], {
    dateStyle: 'full',
    timeStyle: 'short',
  })

  const save = useMutation({
    ...outboxMutation,
    mutationFn: () => endPracticeSession(session.id, fromLocalInput(end).toISOString()),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: practiceQueries.sessions().queryKey })
      invalidateSessionEnd(queryClient)
      onClose()
      onEnded?.()
    },
    meta: { showsError: true },
  })

  return (
    <Modal opened={opened} onClose={onClose} title="When did your session end?" centered>
      <Stack gap="sm">
        <Text size="sm">
          Your session from {started}
          {session.location ? ` at ${session.location}` : ''} was never ended. When did you stop
          practicing?
        </Text>
        <TextInput
          type="datetime-local"
          label="Ended"
          description={
            session.pausedAt
              ? 'Suggested: when you paused it'
              : 'Suggested: half an hour after your last log, or the start'
          }
          value={end}
          onChange={(e) => setEnd(e.currentTarget.value)}
          data-autofocus
        />
        {problem ? (
          <Alert color={warningColor} p="xs">
            <Text size="xs">{problem}</Text>
          </Alert>
        ) : null}
        <ErrorAlert error={save.error} title="Could not end the session" compact />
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
