import { ActionIcon, Button, Group, Modal, Stack, Text, TextInput, Tooltip } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useDisclosure } from '@mantine/hooks'
import { useState } from 'react'
import { achieveGoal } from '../api/goals'
import type { Goal } from '../api/types'
import { achievedColor } from '../colors'
import { AchievedIcon } from '../icons'
import { isStatGoal } from '../lib/goals'
import { invalidateGoals } from '../lib/invalidate'

/** Today as a date input's value, in local time. */
const today = () => new Date().toLocaleDateString('sv')

/**
 * Ticks a goal off. A custom goal is ticked off on the day it was done,
 * today unless picked otherwise; a stat goal no log has met asks first.
 */
export function GoalAchieveButton({ goal }: { goal: Goal }) {
  const [opened, { close, open }] = useDisclosure(false)
  return (
    <>
      <Tooltip label="Mark achieved">
        <ActionIcon size="sm" aria-label="Mark achieved" onClick={open}>
          <AchievedIcon size={14} />
        </ActionIcon>
      </Tooltip>
      {opened && <GoalAchieveModal goal={goal} onClose={close} />}
    </>
  )
}

export function GoalAchieveModal({ goal, onClose }: { goal: Goal; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [date, setDate] = useState(today)
  const mutation = useMutation({
    mutationFn: () => {
      // Noon of the picked day: the day stays the same in every nearby time zone.
      const at = date === today() ? undefined : new Date(`${date}T12:00:00`).toISOString()
      return achieveGoal(goal.id, at)
    },
    onSuccess: () => {
      onClose()
      invalidateGoals(queryClient)
    },
  })
  return (
    <Modal opened onClose={onClose} title="Mark achieved">
      <Stack gap="xs">
        {isStatGoal(goal) ? (
          <Text size="xs" c="dimmed">
            No log has met this goal yet. Mark it achieved anyway?
          </Text>
        ) : null}
        <TextInput
          type="date"
          size="xs"
          label="Achieved on"
          value={date}
          max={today()}
          onChange={(e) => setDate(e.currentTarget.value)}
        />
        <Group justify="flex-end" gap={4}>
          <Button size="xs" variant="subtle" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="xs"
            color={achievedColor}
            onClick={() => mutation.mutate()}
            loading={mutation.isPending}
            disabled={!date}
          >
            Mark achieved
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
