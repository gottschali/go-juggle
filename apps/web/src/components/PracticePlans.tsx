import {
  Anchor,
  Badge,
  Button,
  Group,
  Paper,
  Popover,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AddIcon, PlanIcon, ScheduleIcon, UpNextIcon } from '../icons'
import { errorMessage } from '../api/auth'
import { createPlan, fetchPlanEntries, fetchPlans } from '../api/plans'
import { isoDate } from '../api/stats'
import type { Plan } from '../api/types'
import { planIsOverdue, planScore, planTitle } from '../lib/plan'
import { planHref } from '../lib/routes'
import { uuidv7 } from '../lib/uuid'
import { dangerColor, overdueColor, plannedColor } from '../colors'
import { StartPlanButton } from './PlanDetail'

/** How a plan's entries stand, without opening it. */
function PlanSummary({ plan }: { plan: Plan }) {
  const query = useQuery({
    queryKey: ['plan-entries', plan.id],
    queryFn: () => fetchPlanEntries(plan.id),
  })
  const entries = query.data
  if (!entries) return null
  if (entries.length === 0) {
    return (
      <Text size="xs" c="dimmed">
        empty
      </Text>
    )
  }
  const { met, total } = planScore(entries)
  return (
    <Text size="xs" c="dimmed">
      {met > 0 ? `${met} of ${total} done` : `${total} ${total === 1 ? 'entry' : 'entries'}`}
    </Text>
  )
}

function PlanRow({ plan }: { plan: Plan }) {
  const overdue = planIsOverdue(plan)
  return (
    <Group gap="xs" wrap="nowrap" justify="space-between">
      <Group gap="xs" wrap="nowrap" miw={0}>
        {plan.scheduledFor === null ? <UpNextIcon size={16} /> : <PlanIcon size={16} />}
        <Anchor component={Link} to={planHref(plan.id)} size="sm" truncate>
          {planTitle(plan)}
        </Anchor>
        {overdue ? (
          <Tooltip label="The day has passed. The plan is kept as it is and still offered first.">
            <Badge size="xs" color={overdueColor}>
              Overdue
            </Badge>
          </Tooltip>
        ) : null}
        {plan.location ? (
          <Text size="xs" c="dimmed" truncate>
            {plan.location}
          </Text>
        ) : null}
        <PlanSummary plan={plan} />
      </Group>
      <StartPlanButton plan={plan} />
    </Group>
  )
}

/** Plans a day: a session scheduled for then, which can be filled in now and started on the day. */
function NewPlanButton() {
  const queryClient = useQueryClient()
  const [opened, setOpened] = useState(false)
  const [day, setDay] = useState(() => isoDate(new Date()))
  const [error, setError] = useState<string | null>(null)
  const create = useMutation({
    mutationFn: () => createPlan(uuidv7(), { scheduledFor: day }),
    onSuccess: () => {
      setError(null)
      setOpened(false)
      queryClient.invalidateQueries({ queryKey: ['practice-plans'] })
    },
    onError: async (err) => setError(await errorMessage(err)),
  })

  return (
    <Popover
      opened={opened}
      onChange={setOpened}
      position="bottom-end"
      withArrow
      shadow="md"
      trapFocus
    >
      <Popover.Target>
        <Button
          size="xs"
          variant="light"
          leftSection={<ScheduleIcon size={14} />}
          onClick={() => setOpened((o) => !o)}
        >
          Plan a day
        </Button>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="xs">
          <TextInput
            type="date"
            size="xs"
            label="Practising on"
            value={day}
            onChange={(e) => setDay(e.currentTarget.value)}
            data-autofocus
          />
          {error ? (
            <Text size="xs" c={dangerColor}>
              {error}
            </Text>
          ) : null}
          <Button
            size="xs"
            leftSection={<AddIcon size={14} />}
            onClick={() => create.mutate()}
            loading={create.isPending}
            disabled={day === ''}
          >
            Create plan
          </Button>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}

/**
 * The plans waiting to be practised: the days in the diary, overdue
 * first, and the undated "Up next" queue at the end. A plan is a session
 * that has not started, which is what makes "pick a planned session when
 * you start logging" possible (docs/adr/0002).
 */
export function PracticePlans() {
  const plansQuery = useQuery({ queryKey: ['practice-plans'], queryFn: fetchPlans })
  const plans = plansQuery.data ?? []

  return (
    <Stack gap={6}>
      <Group justify="space-between" align="flex-end">
        <Group gap={4}>
          <PlanIcon size={14} />
          <Text size="sm" fw={500}>
            Plans
          </Text>
          {plans.length > 0 ? (
            <Badge size="xs" variant="light" color={plannedColor}>
              {plans.length}
            </Badge>
          ) : null}
        </Group>
        <NewPlanButton />
      </Group>
      {plans.length === 0 ? (
        <Text size="xs" c="dimmed">
          No plans yet. Plan a day to lay out what you mean to practise, or put a trick on the Up
          next queue from its page.
        </Text>
      ) : (
        <Paper withBorder p="xs" radius="md">
          <Stack gap={6}>
            {plans.map((plan) => (
              <PlanRow key={plan.id} plan={plan} />
            ))}
          </Stack>
        </Paper>
      )}
    </Stack>
  )
}
