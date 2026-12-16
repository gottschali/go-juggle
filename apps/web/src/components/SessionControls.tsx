import { Button, Group, Text } from '@mantine/core'
import { PauseIcon, PlayIcon, StopIcon } from '../icons'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import {
  endPracticeSession,
  pausePracticeSession,
  practiceQueries,
  resumePracticeSession,
} from '../api/practice'
import type { PracticeSession } from '../api/types'
import { useActiveSession } from '../context/activeSession'
import { invalidateSessionEnd } from '../lib/invalidate'
import { isPaused } from '../lib/practiceSession'
import { EndSessionDialog } from './EndSessionDialog'
import { dangerColor } from '../colors'
import { useTranslation } from 'react-i18next'

/** Pause/resume and end buttons for a running session. */
export function SessionControls({ session }: { session: PracticeSession }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const paused = isPaused(session)
  const onSuccess = () =>
    queryClient.invalidateQueries({ queryKey: practiceQueries.sessions().queryKey })

  const pauseOrResume = useMutation({
    mutationFn: () =>
      (paused ? resumePracticeSession : pausePracticeSession)(session.id, new Date().toISOString()),
    onSuccess,
  })
  const end = useMutation({
    mutationFn: () => endPracticeSession(session.id, new Date().toISOString()),
    // Ending a session is when its tricks are graded for review, so more
    // than the session list has to be refreshed.
    onSuccess: () => invalidateSessionEnd(queryClient),
  })
  // A forgotten session isn't ended now (hours after the practice), but
  // when the user says it ended.
  const running = useActiveSession()
  const forgotten =
    running.forgotten && running.session?.id === session.id ? running.suggestedEnd : null
  const [asking, setAsking] = useState(false)

  if (session.endedAt) return null
  const failed = pauseOrResume.error ?? end.error
  return (
    <Group gap="xs" wrap="nowrap">
      {failed ? (
        <Text size="xs" c={dangerColor}>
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
        {paused ? t('shared.resume', 'Resume') : t('shared.pause', 'Pause')}
      </Button>
      <Button
        size="xs"
        variant="light"
        color={dangerColor}
        leftSection={<StopIcon size={14} />}
        onClick={() => (forgotten ? setAsking(true) : end.mutate())}
        loading={end.isPending}
      >
        {t('logs.endSession', 'End session')}
      </Button>
      {forgotten ? (
        <EndSessionDialog
          session={session}
          suggestedEnd={forgotten}
          opened={asking}
          onClose={() => setAsking(false)}
        />
      ) : null}
    </Group>
  )
}
