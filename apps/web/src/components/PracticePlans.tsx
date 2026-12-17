import { Anchor, Badge, Button, Group, Popover, Stack, Text, TextInput } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useDisclosure } from '@mantine/hooks'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AddIcon, PlanIcon, ScheduleIcon, UpNextIcon } from '../icons'
import { createPlan, planQueries } from '../api/plans'
import { isoDate } from '../api/stats'
import type { Plan } from '../api/types'
import { planIsOverdue, planScore, planTitle } from '../lib/plan'
import { planHref } from '../lib/routes'
import { uuidv7 } from '../lib/uuid'
import { plannedColor } from '../colors'
import { ErrorText } from './ErrorAlert'
import { OverdueMark, StartPlanButton } from './PlanDetail'
import { useTranslation } from 'react-i18next'
import { entityName } from '../lib/entityName'

/** How a plan's entries stand, without opening it. */
function PlanSummary({ plan }: { plan: Plan }) {
  const { t } = useTranslation()
  const query = useQuery(planQueries.entries(plan.id))
  const entries = query.data
  if (!entries) return null
  if (entries.length === 0) {
    return (
      <Text size="xs" c="dimmed">
        {t('shared.empty2', 'empty')}
      </Text>
    )
  }
  const { met, total } = planScore(entries)
  return (
    <Text size="xs" c="dimmed">
      {met > 0
        ? t('plans.metOfTotalDone', '{{met}} of {{total}} done', { met, total })
        : t('shared.countEntries', {
            defaultValue_one: '{{count}} entry',
            defaultValue_other: '{{count}} entries',
            count: total,
          })}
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
        {overdue ? <OverdueMark /> : null}
        {plan.location ? (
          <Text size="xs" c="dimmed" truncate>
            {plan.location}
          </Text>
        ) : null}
        <PlanSummary plan={plan} />
      </Group>
      <StartPlanButton plan={plan} compact />
    </Group>
  )
}

/** Plans a day: a session scheduled for then, which can be filled in now and started on the day. */
function NewPlanButton() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [opened, { set: setOpened, close, toggle }] = useDisclosure(false)
  const [day, setDay] = useState(() => isoDate(new Date()))
  const create = useMutation({
    mutationFn: () => createPlan(uuidv7(), { scheduledFor: day }),
    onSuccess: () => {
      close()
      queryClient.invalidateQueries({ queryKey: planQueries.all() })
    },
    meta: { showsError: true, startsGuest: true },
  })

  return (
    <Popover opened={opened} onChange={setOpened} position="bottom-end" trapFocus>
      <Popover.Target>
        <Button size="xs" variant="light" leftSection={<ScheduleIcon size={14} />} onClick={toggle}>
          {t('plans.planADay', 'Plan a day')}
        </Button>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="xs">
          <TextInput
            type="date"
            size="xs"
            label={t('shared.practisingOn', 'Practising on')}
            value={day}
            onChange={(e) => setDay(e.currentTarget.value)}
            data-autofocus
          />
          <ErrorText error={create.error} />
          <Button
            size="xs"
            leftSection={<AddIcon size={14} />}
            onClick={() => create.mutate()}
            loading={create.isPending}
            disabled={day === ''}
          >
            {t('shared.createEntity', 'Create {{entity}}', { entity: entityName('plan', 1) })}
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
 * you start logging" possible.
 */
export function PracticePlans() {
  const { t } = useTranslation()
  const plansQuery = useQuery(planQueries.list())
  const plans = plansQuery.data ?? []

  return (
    <Stack gap={6}>
      <Group justify="space-between" align="flex-end">
        <Group gap={4}>
          <Text size="sm" fw={500}>
            {t('plans.plans', 'Plans')}
          </Text>
          {plans.length > 0 ? (
            <Badge size="xs" color={plannedColor}>
              {plans.length}
            </Badge>
          ) : null}
        </Group>
        <NewPlanButton />
      </Group>
      {plans.length === 0 ? (
        <Text size="xs" c="dimmed">
          {t('shared.noEntitiesYet', 'No {{entity}} yet.', { entity: entityName('plan', 0) })}
        </Text>
      ) : (
        <Stack gap={6}>
          {plans.map((plan) => (
            <PlanRow key={plan.id} plan={plan} />
          ))}
        </Stack>
      )}
    </Stack>
  )
}
