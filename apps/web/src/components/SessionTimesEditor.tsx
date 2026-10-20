import { ActionIcon, Alert, Button, Group, Stack, Text, TextInput, Tooltip } from '@mantine/core'
import { EditIcon } from '../icons'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { errorMessage } from '../api/auth'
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
import { dangerColor, warningColor } from '../colors'

const when = (iso: string) =>
  new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })

function TimesForm({ session, onDone }: { session: PracticeSession; onDone: () => void }) {
  const queryClient = useQueryClient()
  const [start, setStart] = useState(toLocalInput(session.startedAt))
  const [end, setEnd] = useState(session.endedAt ? toLocalInput(session.endedAt) : '')
  const [error, setError] = useState<string | null>(null)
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
    onError: async (err) => setError(await errorMessage(err)),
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
        <Alert color={warningColor} variant="light" p="xs">
          <Text size="xs">{problem}</Text>
        </Alert>
      ) : null}
      {error ? (
        <Alert color={dangerColor} variant="light" p="xs" title="Could not save">
          <Text size="xs">{error}</Text>
        </Alert>
      ) : null}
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
 * When a session started and ended and how long was practiced, with an
 * edit button to correct the times afterwards (a session forgotten
 * running, started late, ...). Times are checked as the server checks
 * them, with a warning before saving.
 */
export function SessionTimesEditor({ session }: { session: PracticeSession }) {
  const [editing, setEditing] = useState(false)
  if (editing) return <TimesForm session={session} onDone={() => setEditing(false)} />

  return (
    <Group gap="xs">
      <Text size="sm" c="dimmed">
        {when(session.startedAt)}
        {session.endedAt
          ? ` to ${when(session.endedAt)}, ${formatDuration(practicedSeconds(session))} practiced`
          : ', still running'}
      </Text>
      <Tooltip label="Edit start and end">
        <ActionIcon
          size="sm"
          variant="subtle"
          aria-label="Edit start and end"
          onClick={() => setEditing(true)}
        >
          <EditIcon size={14} />
        </ActionIcon>
      </Tooltip>
    </Group>
  )
}
