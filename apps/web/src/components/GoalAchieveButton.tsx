import { ActionIcon, Button, Group, Popover, Stack, Text, Tooltip } from '@mantine/core'
import { DatePicker } from '@mantine/dates'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useDisclosure } from '@mantine/hooks'
import { useState } from 'react'
import { achieveGoal } from '../api/goals'
import type { Goal } from '../api/types'
import { achievedColor } from '../colors'
import { AchievedIcon } from '../icons'
import { isStatGoal } from '../lib/goals'
import { invalidateGoals } from '../lib/invalidate'

/** Today as a date picker's value (YYYY-MM-DD), in local time. */
const today = () => new Date().toLocaleDateString('sv')

/**
 * Ticks a goal off. A custom goal is ticked off on the day it was done,
 * today unless picked otherwise; a stat goal no log has met asks first.
 */
export function GoalAchieveButton({ goal }: { goal: Goal }) {
  const queryClient = useQueryClient()
  const [opened, { set: setOpened, close, toggle }] = useDisclosure(false)
  const [date, setDate] = useState(today)
  const mutation = useMutation({
    mutationFn: () => {
      // Noon of the picked day: the day stays the same in every nearby time zone.
      const at = date === today() ? undefined : new Date(`${date}T12:00:00`).toISOString()
      return achieveGoal(goal.id, at)
    },
    onSuccess: () => {
      close()
      invalidateGoals(queryClient)
    },
  })
  return (
    <Popover opened={opened} onChange={setOpened} position="bottom-end" trapFocus>
      <Tooltip label="Mark achieved" disabled={opened}>
        <Popover.Target>
          <ActionIcon size="sm" aria-label="Mark achieved" onClick={toggle}>
            <AchievedIcon size={14} />
          </ActionIcon>
        </Popover.Target>
      </Tooltip>
      <Popover.Dropdown>
        <Stack gap="xs" maw={240}>
          {isStatGoal(goal) ? (
            <Text size="xs" c="dimmed">
              No log has met this goal yet. Mark it achieved anyway?
            </Text>
          ) : null}
          <Text size="xs" fw={500}>
            Achieved on
          </Text>
          <DatePicker size="xs" value={date} maxDate={today()} onChange={(v) => v && setDate(v)} />
          <Group justify="flex-end" gap={4}>
            <Button size="xs" variant="subtle" onClick={close}>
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
