import { ActionIcon, Button, Group, NumberInput, Paper, Stack, Text, Tooltip } from '@mantine/core'
import { DoneIcon, GoalIcon, PlayIcon, ResetIcon, WarningIcon } from '../icons'
import type { AudioRun } from '@gojuggle/audio-tracker-react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createPracticeSession, practiceQueries } from '../api/practice'
import { useAudioPracticeLog } from '../hooks/useAudioPracticeLog'
import { formatDuration } from '../lib/duration'
import { uuidv7 } from '../lib/uuid'
import { TrickPicker } from './TrickPicker'
import { achievedColor, dangerColor, neutralColor } from '../colors'
import { StatusMark } from './StatusMark'
import { useTranslation } from 'react-i18next'

export type PracticeLog = ReturnType<typeof useAudioPracticeLog>

/** The run table's practice-log cell for one run. */
export function RunLogCell({ run, practice }: { run: AudioRun; practice: PracticeLog }) {
  const { t } = useTranslation()
  const entry = practice.runs.get(run)
  if (!entry) {
    return practice.trick ? (
      <Button size="compact-xs" variant="subtle" onClick={() => void practice.log(run)}>
        {t('common.log')}
      </Button>
    ) : (
      <Text size="xs" c="dimmed">
        -
      </Text>
    )
  }
  switch (entry.status) {
    case 'logging':
      return (
        <Text size="xs" c="dimmed">
          {t('audio.logging')}
        </Text>
      )
    case 'logged':
      return (
        <Group gap={4} wrap="nowrap">
          <StatusMark icon={DoneIcon} color={achievedColor}>
            {entry.trickLabel}
          </StatusMark>
          <Tooltip label={t('audio.undoDeleteLog')}>
            <ActionIcon
              size="sm"
              color={neutralColor}
              aria-label={t('audio.undoLog')}
              onClick={() => void practice.unlog(run)}
            >
              <ResetIcon size={14} />
            </ActionIcon>
          </Tooltip>
        </Group>
      )
    case 'skipped':
      return (
        <Group gap={4} wrap="nowrap">
          <Text size="xs" c="dimmed">
            {t('audio.short')}
          </Text>
          <Button size="compact-xs" variant="subtle" onClick={() => void practice.log(run)}>
            {t('audio.logAnyway')}
          </Button>
        </Group>
      )
    case 'failed':
      return (
        <Group gap={4} wrap="nowrap">
          <StatusMark icon={WarningIcon} color={dangerColor} tooltip={entry.error}>
            {t('audio.notRecorded')}
          </StatusMark>
          <Button size="compact-xs" variant="subtle" onClick={() => void practice.log(run)}>
            {t('common.retry')}
          </Button>
        </Group>
      )
  }
}

/**
 * Practice mode for the Audio Counter (#118): pick a trick and each
 * completed run is logged as a duration observation, in the open practice
 * session if there is one. Runs below the noise floor are kept on screen
 * but not logged; every logged run can be undone from the run table.
 */
export function AudioPracticeMode({
  practice,
  onTrick,
}: {
  practice: PracticeLog
  onTrick: (label: string) => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const startSession = useMutation({
    mutationFn: () => createPracticeSession(uuidv7(), new Date().toISOString()),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: practiceQueries.sessions().queryKey }),
  })
  const session = practice.openSession

  return (
    <Paper p="sm" radius="md">
      <Stack gap="xs">
        <Group gap="xs">
          <GoalIcon size={18} />
          <Text fw={600} size="sm">
            {t('audio.logRunsPractice')}
          </Text>
        </Group>
        <TrickPicker
          value={practice.trick?.id ?? ''}
          constraints={session?.constraints}
          onChange={(id, label) => {
            practice.setTrick(id ? { id, label } : null)
            onTrick(label)
          }}
          placeholder={t('audio.pickCreateTrick')}
        />
        {practice.trick ? (
          <Group gap="md" align="flex-end" justify="space-between">
            <Text size="xs" c="dimmed">
              {session ? (
                <>
                  {t('audio.addingSessionStarted', {
                    val: new Date(session.startedAt).toLocaleTimeString(),
                  })}{' '}
                </>
              ) : (
                <>{t('audio.loggingWithoutSession')} </>
              )}
              {practice.loggedSeconds > 0
                ? t('audio.loggedSecondsLoggedFar', {
                    loggedSeconds: formatDuration(practice.loggedSeconds),
                  })
                : t('audio.completedRunLogged')}
            </Text>
            <Group gap="xs" align="flex-end" wrap="nowrap">
              {session ? null : (
                <Button
                  size="xs"
                  variant="light"
                  leftSection={<PlayIcon size={14} />}
                  onClick={() => startSession.mutate()}
                  loading={startSession.isPending}
                >
                  {t('common.startSession')}
                </Button>
              )}
              <NumberInput
                size="xs"
                w={150}
                label={t('audio.skipRunsUnder')}
                rightSection={
                  <Text size="xs" c="dimmed" pr={28}>
                    {t('audio.seconds')}
                  </Text>
                }
                rightSectionWidth={80}
                min={1}
                value={practice.minSeconds}
                onChange={(v) => practice.setMinSeconds(typeof v === 'number' && v >= 1 ? v : 1)}
              />
            </Group>
          </Group>
        ) : (
          <Text size="xs" c="dimmed">
            {t('audio.pickTrickLog')}
          </Text>
        )}
      </Stack>
    </Paper>
  )
}
