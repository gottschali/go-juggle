import {
  Alert,
  Button,
  Group,
  Modal,
  NumberInput,
  Select,
  Stack,
  Switch,
  Text,
  TextInput,
} from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { errorMessage } from '../api/auth'
import { updateGoal, type UpdateGoalInput } from '../api/goals'
import type { Goal, GoalStat } from '../api/types'
import { dangerColor, milestoneColor } from '../colors'
import { MilestoneIcon } from '../icons'
import { isStatGoal, MAX_GOAL_DESCRIPTION } from '../lib/goals'
import { invalidateGoals } from '../lib/invalidate'
import { DurationInput } from './DurationInput'

/** How many milestones not yet achieved the server allows at once. */
export const MAX_OPEN_MILESTONES = 5

/**
 * Edits one goal: a stat goal's stat and target, or a custom goal's text,
 * and whether it is a milestone. The milestone switch lives only here, so
 * goals don't become milestones by accident. The metric, the hand, the
 * list and the deadline stay as they are.
 */
export function EditGoalModal({
  goal,
  opened,
  onClose,
}: {
  goal: Goal
  opened: boolean
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const stat = isStatGoal(goal) ? goal : null
  const [goalStat, setGoalStat] = useState<GoalStat>(stat?.stat ?? 'best')
  const [target, setTarget] = useState<number | ''>(stat?.target ?? '')
  const [description, setDescription] = useState(goal.description ?? '')
  const [milestone, setMilestone] = useState(goal.milestone)
  const [error, setError] = useState<string | null>(null)

  const save = useMutation({
    mutationFn: () => {
      const keep = {
        deadline: goal.deadline ?? undefined,
        windowSessions: goal.windowSessions ?? undefined,
        milestone,
      }
      const input: UpdateGoalInput = stat
        ? { ...keep, stat: goalStat, comparator: stat.comparator, target: Number(target) }
        : { ...keep, description: description.trim() }
      return updateGoal(goal.id, input)
    },
    onSuccess: () => {
      invalidateGoals(queryClient)
      setError(null)
      onClose()
    },
    onError: async (err) => setError(await errorMessage(err)),
  })

  const ready = stat ? target !== '' && Number(target) > 0 : description.trim() !== ''
  return (
    <Modal opened={opened} onClose={onClose} title="Edit goal" size="sm">
      <Stack gap="xs">
        {stat ? (
          <Group gap="xs" align="flex-end" wrap="nowrap">
            <Select
              label="Statistic"
              size="xs"
              value={goalStat}
              onChange={(v) => setGoalStat((v ?? 'best') as GoalStat)}
              data={[
                { value: 'best', label: 'Best' },
                { value: 'mean', label: 'Mean' },
                { value: 'total', label: 'Total' },
              ]}
              w={110}
            />
            {stat.metric === 'duration' ? (
              <DurationInput value={target} onChange={setTarget} label="Target" size="xs" />
            ) : (
              <NumberInput
                size="xs"
                label="Target catches"
                min={1}
                value={target}
                onChange={(v) => setTarget(v === '' ? '' : Number(v))}
                style={{ flex: 1 }}
              />
            )}
          </Group>
        ) : (
          <TextInput
            size="xs"
            label="Goal"
            value={description}
            maxLength={MAX_GOAL_DESCRIPTION}
            onChange={(e) => setDescription(e.currentTarget.value)}
          />
        )}
        <Switch
          checked={milestone}
          onChange={(e) => setMilestone(e.currentTarget.checked)}
          label={
            <Group gap={4} wrap="nowrap">
              <MilestoneIcon size={14} color={milestoneColor} aria-hidden />
              Milestone
            </Group>
          }
          description={`A goal that matters much more than the others. You can have ${MAX_OPEN_MILESTONES} you haven't achieved yet.`}
        />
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
            disabled={!ready}
          >
            Save
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
