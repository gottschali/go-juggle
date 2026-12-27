import { Anchor, Group, Loader, Progress, Select, Stack, Text } from '@mantine/core'
import { CompletedIcon, SortDescendingIcon } from '../../icons'
import { useQuery } from '@tanstack/react-query'
import { useUrlState } from '../../lib/urlState'
import { Link } from 'react-router-dom'
import { listQueries } from '../../api/lists'
import { goalQueries } from '../../api/goals'
import { MilestoneMark } from '../../components/MilestoneMark'
import type { Goal, TrickList } from '../../api/types'
import {
  goalAchievedOn,
  goalOrderOptions,
  goalSummary,
  sortGoals,
  type GoalOrder,
} from '../../lib/goals'
import { LayoutToggle, ResponsiveDataTable } from '../../components/ResponsiveDataTable'
import { useIsMobile } from '../../hooks/useIsMobile'
import { useTableLayout } from '../../hooks/useTableLayout'
import { ListIcon } from '../../components/ListIcon'
import { listHref, trickHref } from '../../lib/routes'
import { accentColor, achievedColor } from '../../colors'
import { StatusMark } from '../../components/StatusMark'
import { useTranslation } from 'react-i18next'
import { noun } from '../../lib/noun'

function GoalTrick({ goal }: { goal: Goal }) {
  return (
    <Group gap={4} wrap="nowrap" miw={0}>
      {goal.milestone ? <MilestoneMark /> : null}
      <Anchor
        component={Link}
        to={trickHref(goal.trickId)}
        size="sm"
        fw={goal.milestone ? 700 : undefined}
        truncate
      >
        {goal.trick.name ?? goal.trick.siteswap ?? noun('trick', 1, 'title')}
      </Anchor>
    </Group>
  )
}

/** The list a goal sits on, if any, linked. */
function GoalList({ goal, lists }: { goal: Goal; lists?: TrickList[] }) {
  const list = goal.listId ? lists?.find((l) => l.id === goal.listId) : undefined
  if (!list) return null
  return (
    <Anchor component={Link} to={listHref(list.id)} size="xs" c="dimmed">
      <Group gap={2} wrap="nowrap">
        <ListIcon name={list.icon} size={12} />
        {list.name}
      </Group>
    </Anchor>
  )
}

function GoalProgress({ goal }: { goal: Goal }) {
  return (
    <Progress
      value={goal.progress * 100}
      size="sm"
      color={goal.achieved ? achievedColor : accentColor}
    />
  )
}

/** When it was achieved, or how far along it is. */
function GoalStatus({ goal }: { goal: Goal }) {
  const { t } = useTranslation()
  if (!goal.achieved) {
    return (
      <Text size="xs" c="dimmed">
        {Math.round(goal.progress * 100)}%
      </Text>
    )
  }
  const achievedOn = goalAchievedOn(goal)
  return (
    <StatusMark
      icon={CompletedIcon}
      color={achievedColor}
      tooltip={
        achievedOn
          ? t('goals.achievedVal', {
              val: new Date(achievedOn).toLocaleString(),
            })
          : undefined
      }
    >
      {achievedOn ? new Date(achievedOn).toLocaleDateString() : t('common.achieved')}
    </StatusMark>
  )
}

export function GoalsTab() {
  const { t } = useTranslation()
  const [order, setOrder] = useUrlState('goalOrder')
  const [layout, setLayout] = useTableLayout()
  const isMobile = useIsMobile()
  const goalsQuery = useQuery(goalQueries.list())
  // Names the list a goal sits on, so the row can link to it.
  const listsQuery = useQuery(listQueries.list())
  const goals = goalsQuery.data ?? []

  if (goalsQuery.isLoading) return <Loader />
  return (
    <Stack gap="md">
      <Group gap="xs" wrap="nowrap" justify="flex-end">
        {/* A phone has room for the controls only; the tab says goals. */}
        <Text size="sm" fw={500} mr="auto" visibleFrom="sm">
          {t('common.noun', { noun: noun('goal', 2) })}
        </Text>
        <Select
          size={isMobile ? 'sm' : 'xs'}
          aria-label={t('goals.sortGoals')}
          leftSection={<SortDescendingIcon size={14} />}
          data={goalOrderOptions}
          value={order}
          onChange={(v) => v && void setOrder(v as GoalOrder)}
          allowDeselect={false}
          w={180}
        />
        <LayoutToggle layout={layout} onChange={setLayout} />
      </Group>
      {goals.length === 0 ? (
        <Stack gap={2}>
          <Text size="sm" c="dimmed">
            {t('common.noEntityYet', { entity: noun('goal', 0) })}
          </Text>
          <Text size="sm" c="dimmed">
            {t('goals.setTricksPage')}
          </Text>
        </Stack>
      ) : (
        <ResponsiveDataTable<Goal>
          records={sortGoals(goals, order)}
          noHeader
          externalToolbar
          renderCard={(g) => (
            <Stack gap={4}>
              <Group gap="xs" justify="space-between" wrap="nowrap">
                <GoalTrick goal={g} />
                <GoalStatus goal={g} />
              </Group>
              <Text size="xs" c="dimmed">
                {goalSummary(g)}
              </Text>
              <GoalProgress goal={g} />
              <GoalList goal={g} lists={listsQuery.data} />
            </Stack>
          )}
          columns={[
            { accessor: 'trick', render: (g) => <GoalTrick goal={g} /> },
            {
              accessor: 'summary',
              render: (g) => <Text size="sm">{goalSummary(g)}</Text>,
            },
            { accessor: 'list', render: (g) => <GoalList goal={g} lists={listsQuery.data} /> },
            { accessor: 'progress', width: 160, render: (g) => <GoalProgress goal={g} /> },
            {
              accessor: 'status',
              width: 150,
              textAlign: 'right',
              render: (g) => <GoalStatus goal={g} />,
            },
          ]}
        />
      )}
    </Stack>
  )
}
