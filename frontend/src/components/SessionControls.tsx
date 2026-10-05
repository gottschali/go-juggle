import { Button, Group, Text } from '@mantine/core'
import { PauseIcon } from '@phosphor-icons/react/dist/icons/Pause'
import { PlayIcon } from '@phosphor-icons/react/dist/icons/Play'
import { StopIcon } from '@phosphor-icons/react/dist/icons/Stop'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { endPracticeSession, pausePracticeSession, resumePracticeSession } from '../api/practice'
import type { PracticeSession } from '../api/types'
import { isPaused } from '../lib/practiceSession'

/** Pause/resume and end buttons for a running session. */
export function SessionControls({ session }: { session: PracticeSession }) {
  const queryClient = useQueryClient()
  const paused = isPaused(session)
  const onSuccess = () => queryClient.invalidateQueries({ queryKey: ['practice-sessions'] })

  const pauseOrResume = useMutation({
    mutationFn: () => (paused ? resumePracticeSession : pausePracticeSession)(session.id, new Date().toISOString()),
    onSuccess,
  })
  const end = useMutation({
    mutationFn: () => endPracticeSession(session.id, new Date().toISOString()),
    onSuccess,
  })

  if (session.endedAt) return null
  const failed = pauseOrResume.error ?? end.error
  return (
    <Group gap="xs" wrap="nowrap">
      {failed ? (
        <Text size="xs" c="red">
          {failed.message}
        </Text>
      ) : null}
      <Button
        size="xs"
        variant="light"
        leftSection={paused ? <PlayIcon size={14} /> : <PauseIcon size={14} />}
        onClick={() => pauseOrResume.mutate()}
        loading={pauseOrResume.isPending}
      >
        {paused ? 'Resume' : 'Pause'}
      </Button>
      <Button
        size="xs"
        variant="light"
        color="red"
        leftSection={<StopIcon size={14} />}
        onClick={() => end.mutate()}
        loading={end.isPending}
      >
        End session
      </Button>
    </Group>
  )
}
