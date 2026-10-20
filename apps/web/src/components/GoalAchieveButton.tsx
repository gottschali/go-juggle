import { ActionIcon, Button, Group, Popover, Stack, Text, TextInput, Tooltip } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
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
  const queryClient = useQueryClient()
  const [opened, setOpened] = useState(false)
  const [date, setDate] = useState(today)
  const mutation = useMutation({
    mutationFn: () => {
      // Noon of the picked day: the day stays the same in every nearby time zone.
      const at = date === today() ? undefined : new Date(`${date}T12:00:00`).toISOString()
      return achieveGoal(goal.id, at)
    },
    onSuccess: () => {
      setOpened(false)
      invalidateGoals(queryClient)
    },
  })
  return (
    <Popover opened={opened} onChange={setOpened} position="bottom-end" withArrow trapFocus>
      <Popover.Target>
        <Tooltip label="Mark achieved" disabled={opened}>
          <ActionIcon
            size="sm"
            variant="subtle"
            aria-label="Mark achieved"
            onClick={() => setOpened((o) => !o)}
          >
            <AchievedIcon size={14} />
          </ActionIcon>
        </Tooltip>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="xs" maw={240}>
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
            <Button size="xs" variant="subtle" onClick={() => setOpened(false)}>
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
      </Popover.Dropdown>
    </Popover>
  )
}
