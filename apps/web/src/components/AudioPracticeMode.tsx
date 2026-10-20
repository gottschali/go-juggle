import {
  ActionIcon,
  Badge,
  Button,
  Group,
  NumberInput,
  Paper,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core'
import { DoneIcon, GoalIcon, PlayIcon, ResetIcon } from '../icons'
import type { Sequence } from '@gojuggle/audio-tracker-react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createPracticeSession, practiceQueries } from '../api/practice'
import { useAudioPracticeLog } from '../hooks/useAudioPracticeLog'
import { uuidv7 } from '../lib/uuid'
import { TrickPicker } from './TrickPicker'
import { achievedColor, dangerColor, neutralColor } from '../colors'

type PracticeLog = ReturnType<typeof useAudioPracticeLog>

/** The run table's practice-log cell for one run. */
export function RunLogCell({ seq, practice }: { seq: Sequence; practice: PracticeLog }) {
  const entry = practice.runs.get(seq)
  if (!entry) {
    return practice.trick ? (
      <Button size="compact-xs" variant="subtle" onClick={() => void practice.log(seq)}>
        Log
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
          Logging...
        </Text>
      )
    case 'logged':
      return (
        <Group gap={4} wrap="nowrap">
          <Badge
            size="sm"
            color={achievedColor}
            variant="light"
            leftSection={<DoneIcon size={10} />}
          >
            {entry.trickLabel}
          </Badge>
          <Tooltip label="Undo: delete this log">
            <ActionIcon
              size="sm"
              variant="subtle"
              color={neutralColor}
              aria-label="Undo log"
              onClick={() => void practice.unlog(seq)}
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
            Too short
          </Text>
          <Button size="compact-xs" variant="subtle" onClick={() => void practice.log(seq)}>
            Log anyway
          </Button>
        </Group>
      )
    case 'failed':
      return (
        <Group gap={4} wrap="nowrap">
          <Tooltip label={entry.error}>
            <Badge size="sm" color={dangerColor} variant="light">
              Not recorded
            </Badge>
          </Tooltip>
          <Button size="compact-xs" variant="subtle" onClick={() => void practice.log(seq)}>
            Retry
          </Button>
        </Group>
      )
  }
}

/**
 * Practice mode for the Audio Counter (#118): pick a trick and each
 * completed run is logged as a catches observation, in the open practice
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
  const queryClient = useQueryClient()
  const startSession = useMutation({
    mutationFn: () => createPracticeSession(uuidv7(), new Date().toISOString()),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: practiceQueries.sessions().queryKey }),
  })
  const session = practice.openSession

  return (
    <Paper withBorder p="sm" radius="md">
      <Stack gap="xs">
        <Group gap="xs">
          <GoalIcon size={18} />
          <Text fw={600} size="sm">
            Log runs to your practice
          </Text>
        </Group>
        <TrickPicker
          value={practice.trick?.id ?? ''}
          onChange={(id, label) => {
            practice.setTrick(id ? { id, label } : null)
            onTrick(label)
          }}
          placeholder="Pick or create the trick you're juggling"
        />
        {practice.trick ? (
          <Group gap="md" align="flex-end" justify="space-between">
            <Text size="xs" c="dimmed">
              {session ? (
                <>
                  Adding to the session started {new Date(session.startedAt).toLocaleTimeString()}
                  .{' '}
                </>
              ) : (
                <>Logging without a session. </>
              )}
              {practice.loggedCatches > 0
                ? `${practice.loggedCatches} catches logged so far.`
                : 'Each completed run is logged as it finishes.'}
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
                  Start session
                </Button>
              )}
              <NumberInput
                size="xs"
                w={150}
                label="Skip runs under"
                rightSection={
                  <Text size="xs" c="dimmed" pr={28}>
                    catches
                  </Text>
                }
                rightSectionWidth={80}
                min={1}
                value={practice.minCatches}
                onChange={(v) => practice.setMinCatches(typeof v === 'number' && v >= 1 ? v : 1)}
              />
            </Group>
          </Group>
        ) : (
          <Text size="xs" c="dimmed">
            Pick a trick to log each completed run automatically. Without one, the counter only
            counts.
          </Text>
        )}
      </Stack>
    </Paper>
  )
}
