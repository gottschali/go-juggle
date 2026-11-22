import { Alert, Button, Group, Stack, Text, TextInput } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { ErrorAlert } from './ErrorAlert'
import { statsQueries } from '../api/stats'
import { practiceQueries, updatePracticeSessionTimes } from '../api/practice'
import type { PracticeSession } from '../api/types'
import { formatDuration } from '../lib/duration'
import {
  fromLocalInput,
  practicedSeconds,
  sessionTimesProblem,
  toLocalInput,
} from '../lib/practiceSession'
import { warningColor } from '../colors'

const when = (iso: string) =>
  new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })

function TimesForm({ session, onDone }: { session: PracticeSession; onDone: () => void }) {
  const queryClient = useQueryClient()
  const [start, setStart] = useState(toLocalInput(session.startedAt))
  const [end, setEnd] = useState(session.endedAt ? toLocalInput(session.endedAt) : '')
  const ended = Boolean(session.endedAt)
  const problem = sessionTimesProblem(fromLocalInput(start), ended ? fromLocalInput(end) : null)

  const save = useMutation({
    mutationFn: () =>
      updatePracticeSessionTimes(session.id, {
        startedAt: fromLocalInput(start).toISOString(),
        endedAt: ended ? fromLocalInput(end).toISOString() : undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: practiceQueries.sessions().queryKey })
      queryClient.invalidateQueries({ queryKey: statsQueries.allActivity() })
      onDone()
    },
    meta: { showsError: true },
  })

  return (
    <Stack gap="xs" maw={520}>
      <Group gap="xs" align="flex-start" grow>
        <TextInput
          type="datetime-local"
          size="xs"
          label="Started"
          value={start}
          onChange={(e) => setStart(e.currentTarget.value)}
        />
        {ended ? (
          <TextInput
            type="datetime-local"
            size="xs"
            label="Ended"
            value={end}
            onChange={(e) => setEnd(e.currentTarget.value)}
          />
        ) : null}
      </Group>
      {problem ? (
        <Alert color={warningColor} p="xs">
          <Text size="xs">{problem}</Text>
        </Alert>
      ) : null}
      <ErrorAlert error={save.error} title="Could not save" compact />
      <Group gap="xs">
        <Button
          size="xs"
          onClick={() => save.mutate()}
          loading={save.isPending}
          disabled={problem !== null}
        >
          Save
        </Button>
        <Button size="xs" variant="subtle" onClick={onDone}>
          Cancel
        </Button>
      </Group>
    </Stack>
  )
}

/**
 * When an ended session ended and how long was practiced (the page's heading
 * has the start), turning into a form to correct the times afterwards (a
 * session forgotten running, started late, ...) while `editing`; the
 * session's Edit action starts it. Times are checked as the server checks
 * them, with a warning before saving.
 */
export function SessionTimesEditor({
  session,
  editing,
  onDone,
}: {
  session: PracticeSession
  editing: boolean
  onDone: () => void
}) {
  if (editing) return <TimesForm session={session} onDone={onDone} />

  // The page's heading is the start, and a running session has no more to say.
  if (!session.endedAt) return null
  return (
    <Text size="sm" c="dimmed">
      Ended {when(session.endedAt)}, {formatDuration(practicedSeconds(session))} practiced
    </Text>
  )
}
