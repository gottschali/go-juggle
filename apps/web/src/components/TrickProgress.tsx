import {
  ActionIcon,
  Anchor,
  Badge,
  Button,
  Checkbox,
  Group,
  Menu,
  NumberInput,
  Popover,
  Progress,
  SegmentedControl,
  Select,
  Stack,
  Table,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import {
  AchievedIcon,
  AddIcon,
  CustomGoalIcon,
  DeleteIcon,
  DurationIcon,
  GoalIcon,
  TrickListsIcon,
  UndoIcon,
} from '../icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { errorMessage } from '../api/auth'
import { trickQueries } from '../api/tricks'
import { deletePracticeLog, practiceQueries } from '../api/practice'
import { addGoalToList, listQueries, removeGoalFromList } from '../api/lists'
import { createGoal, deleteGoal, goalQueries, unachieveGoal } from '../api/goals'
import { clearTrickRate, setTrickRate } from '../api/rate'
import type { Goal, GoalStat, Metric, MetricStats, PracticeLog, TrickRate } from '../api/types'
import { uuidv7 } from '../lib/uuid'
import { formatMetricValue } from '../lib/duration'
import { bestRun, estimateLabel, formatRate, hasRate, rateSourceLabel } from '../lib/rate'
import { listHref, sessionHref } from '../lib/routes'
import {
  goalCurrent,
  goalPresets,
  goalSummary,
  hasPreset,
  isStatGoal,
  MAX_GOAL_DESCRIPTION,
  sortGoals,
  type GoalPreset,
} from '../lib/goals'
import { isOneSided, type HandSide } from '../lib/handSide'
import { invalidateGoals, invalidatePracticeData } from '../lib/invalidate'
import { HandSideBadge, HandSidePicker } from './HandSide'
import { DeleteConfirmModal } from './DeleteConfirmModal'
import { GoalAchieveButton } from './GoalAchieveButton'
import { HelpLink } from './HelpLink'
import { LogPracticeForm } from './LogPracticeForm'
import { ListIcon } from './ListIcon'
import { MetricValueInput } from './MetricValueInput'
import { NewListModal } from './ListForm'
import { achievedColor, dangerColor, openGoalColor } from '../colors'

/**
 * Which list the goal belongs to: picking one puts the goal (and its
 * trick) on that list, picking the same one again takes it off. A goal
 * belongs to at most one list, so this is a radio, not a set of checks.
 */
function GoalListMenu({ goal }: { goal: Goal }) {
  const queryClient = useQueryClient()
  const listsQuery = useQuery(listQueries.list())
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const lists = (listsQuery.data ?? []).filter((l) => l.owned)
  const on = lists.find((l) => l.id === goal.listId)
  const move = useMutation({
    meta: { tourEvent: 'goal-listed' },
    mutationFn: ({ listId, add }: { listId: string; add: boolean }) =>
      add ? addGoalToList(listId, goal.id) : removeGoalFromList(listId, goal.id),
    onSuccess: () => {
      setError(null)
      invalidateGoals(queryClient)
    },
    onError: async (err) => setError(await errorMessage(err)),
  })

  return (
    <>
      <Menu position="bottom-end" closeOnItemClick={false} onClose={() => setError(null)}>
        <Menu.Target>
          <Tooltip label={on ? `On ${on.name}` : 'Put this goal on a list'}>
            <ActionIcon
              size="sm"
              variant={on ? 'light' : 'subtle'}
              aria-label="List"
              data-tour="goal-lists"
              data-tour-goal={goal.id}
            >
              {on ? <ListIcon name={on.icon} size={14} /> : <TrickListsIcon size={14} />}
            </ActionIcon>
          </Tooltip>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Label>On a list</Menu.Label>
          {lists.map((l) => {
            const member = l.id === goal.listId
            return (
              <Menu.Item
                key={l.id}
                leftSection={<ListIcon name={l.icon} size={14} />}
                rightSection={
                  <Checkbox size="xs" radius="xl" checked={member} readOnly tabIndex={-1} />
                }
                onClick={() => move.mutate({ listId: l.id, add: !member })}
              >
                {l.name}
              </Menu.Item>
            )
          })}
          {error ? (
            <Text size="xs" c={dangerColor} px="sm" maw={220}>
              {error}
            </Text>
          ) : null}
          {on ? (
            <>
              <Menu.Divider />
              <Menu.Item
                component={Link}
                to={listHref(on.id)}
                leftSection={<ListIcon name={on.icon} size={14} />}
              >
                Open {on.name}
              </Menu.Item>
            </>
          ) : null}
          {lists.length > 0 ? <Menu.Divider /> : null}
          <Menu.Item
            leftSection={<AddIcon size={14} />}
            closeMenuOnClick
            onClick={() => setCreating(true)}
          >
            New list...
          </Menu.Item>
        </Menu.Dropdown>
      </Menu>
      <NewListModal
        opened={creating}
        onClose={() => setCreating(false)}
        submitLabel="Create list"
        onCreated={(list) =>
          addGoalToList(list.id, goal.id).then(() => invalidateGoals(queryClient))
        }
      />
    </>
  )
}

/**
 * The list a goal sits on, as a link beside it: a goal that belongs to a
 * list is usually read as part of that list, so make it one click away.
 */
function GoalListLink({ goal }: { goal: Goal }) {
  const listsQuery = useQuery(listQueries.list())
  const list = goal.listId ? listsQuery.data?.find((l) => l.id === goal.listId) : undefined
  if (!list) return null
  return (
    <Tooltip label={`Open ${list.name}`}>
      <Anchor
        component={Link}
        to={listHref(list.id)}
        size="xs"
        c="dimmed"
        style={{ flexShrink: 0 }}
      >
        <Group gap={2} wrap="nowrap">
          <ListIcon name={list.icon} size={12} />
          {list.name}
        </Group>
      </Anchor>
    </Tooltip>
  )
}

function GoalRow({ goal }: { goal: Goal }) {
  const queryClient = useQueryClient()
  const invalidate = () => invalidateGoals(queryClient)

  const undoMutation = useMutation({
    mutationFn: () => unachieveGoal(goal.id),
    onSuccess: invalidate,
  })
  const deleteMutation = useMutation({
    mutationFn: () => deleteGoal(goal.id),
    onSuccess: invalidate,
  })

  const { achieved } = goal
  const stat = isStatGoal(goal)
  const current = goalCurrent(goal)

  return (
    <Stack gap={4}>
      <Group justify="space-between" wrap="nowrap">
        <Group gap={6} wrap="nowrap" miw={0}>
          {stat ? null : (
            <Tooltip label="A custom goal: only you tick it off">
              <CustomGoalIcon size={14} style={{ flexShrink: 0 }} aria-label="Custom goal" />
            </Tooltip>
          )}
          <Text size="sm">
            {goalSummary(goal)}
            {stat ? (current != null ? ` (now ${current})` : ' (no data yet)') : null}
          </Text>
          <GoalListLink goal={goal} />
        </Group>
        <Group gap={4} wrap="nowrap">
          {achieved ? (
            <Tooltip
              label={
                goal.achievedAt
                  ? `Marked achieved on ${new Date(goal.achievedAt).toLocaleDateString()}`
                  : 'Met by your logs'
              }
            >
              <Badge color={achievedColor} leftSection={<AchievedIcon size={10} />}>
                Achieved
              </Badge>
            </Tooltip>
          ) : (
            <GoalAchieveButton goal={goal} />
          )}
          {goal.achievedAt ? (
            <Tooltip
              label={
                stat ? 'Take back the mark (your logs may still meet it)' : 'Take back the mark'
              }
            >
              <ActionIcon
                size="sm"
                aria-label="Unmark achieved"
                onClick={() => undoMutation.mutate()}
                loading={undoMutation.isPending}
              >
                <UndoIcon size={14} />
              </ActionIcon>
            </Tooltip>
          ) : null}
          <GoalListMenu goal={goal} />
          <Tooltip label="Delete goal">
            <ActionIcon
              size="sm"
              color={dangerColor}
              aria-label="Delete goal"
              onClick={() => deleteMutation.mutate()}
              loading={deleteMutation.isPending}
            >
              <DeleteIcon size={14} />
            </ActionIcon>
          </Tooltip>
        </Group>
      </Group>
      {stat ? (
        <Progress
          value={goal.progress * 100}
          size="sm"
          color={achieved ? achievedColor : openGoalColor}
        />
      ) : null}
    </Stack>
  )
}

/** One-click buttons for the common goals the trick doesn't have yet. */
function GoalPresets({
  trickId,
  props,
  goals,
}: {
  trickId: string
  props: number | null | undefined
  goals: Goal[]
}) {
  const queryClient = useQueryClient()
  const mutation = useMutation({
    meta: { tourEvent: 'goal-created' },
    mutationFn: (preset: GoalPreset) =>
      createGoal({
        id: uuidv7(),
        trickId,
        metric: preset.metric,
        stat: preset.stat,
        comparator: preset.comparator,
        target: preset.target,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: goalQueries.all() }),
  })
  const presets = goalPresets(props).filter((p) => !hasPreset(goals, p))
  if (presets.length === 0) return null
  return (
    <Group gap={4}>
      <Text size="xs" c="dimmed">
        Suggested:
      </Text>
      {presets.map((p) => (
        <Button
          key={p.id}
          size="compact-xs"
          variant="light"
          leftSection={
            p.metric === 'duration' ? <DurationIcon size={12} /> : <GoalIcon size={12} />
          }
          onClick={() => mutation.mutate(p)}
          loading={mutation.isPending && mutation.variables?.id === p.id}
        >
          {p.label}
        </Button>
      ))}
    </Group>
  )
}

type GoalKind = 'stat' | 'custom'

function CreateGoalForm({ trickId, siteswap }: { trickId: string; siteswap: string | null }) {
  const oneSided = isOneSided(siteswap)
  const queryClient = useQueryClient()
  const [kind, setKind] = useState<GoalKind>('stat')
  const [metric, setMetric] = useState<Metric>('catches')
  const [stat, setStat] = useState<GoalStat>('best')
  const [target, setTarget] = useState<number | ''>('')
  const [description, setDescription] = useState('')
  const [side, setSide] = useState<HandSide | ''>('')

  const mutation = useMutation({
    meta: { tourEvent: 'goal-created' },
    mutationFn: () => {
      const common = { id: uuidv7(), trickId, side: oneSided && side ? side : undefined }
      return kind === 'custom'
        ? createGoal({ ...common, description: description.trim() })
        : createGoal({ ...common, metric, stat, comparator: 'gte', target: Number(target) })
    },
    onSuccess: () => {
      setTarget('')
      setDescription('')
      queryClient.invalidateQueries({ queryKey: goalQueries.all() })
    },
  })
  const ready = kind === 'custom' ? description.trim() !== '' : target !== ''

  return (
    <Group gap={4} wrap="wrap">
      <SegmentedControl
        size="xs"
        value={kind}
        onChange={(v) => setKind(v as GoalKind)}
        data={[
          { value: 'stat', label: 'Target' },
          { value: 'custom', label: 'Custom' },
        ]}
        aria-label="Kind of goal"
      />
      {kind === 'custom' ? (
        <TextInput
          size="xs"
          placeholder="e.g. Juggle it on the summit"
          aria-label="Goal"
          value={description}
          maxLength={MAX_GOAL_DESCRIPTION}
          onChange={(e) => setDescription(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && ready) mutation.mutate()
          }}
          style={{ flex: 1, minWidth: 180 }}
        />
      ) : (
        <>
          <Select
            size="xs"
            value={stat}
            onChange={(v) => setStat((v ?? 'best') as GoalStat)}
            data={[
              { value: 'best', label: 'Best' },
              { value: 'mean', label: 'Mean' },
              { value: 'total', label: 'Total' },
            ]}
            w={110}
          />
          <MetricValueInput
            metric={metric}
            onMetricChange={(m) => {
              // A catch count makes no sense as a duration and vice versa.
              if (m !== metric) setTarget('')
              setMetric(m)
            }}
            value={target}
            onValueChange={setTarget}
            siteswap={siteswap}
          />
        </>
      )}
      {oneSided ? <HandSidePicker value={side} onChange={setSide} anyLabel="Either" /> : null}
      <Button
        size="xs"
        variant="light"
        onClick={() => mutation.mutate()}
        loading={mutation.isPending}
        disabled={!ready}
      >
        Add goal
      </Button>
    </Group>
  )
}

function LogRow({ log }: { log: PracticeLog }) {
  const queryClient = useQueryClient()
  const [confirming, setConfirming] = useState(false)
  const value = log.maxValue != null ? formatMetricValue(log.metric, log.maxValue) : ''
  const remove = async () => {
    await deletePracticeLog(log.id)
    if (log.sessionId)
      queryClient.invalidateQueries({
        queryKey: practiceQueries.sessionLogs(log.sessionId).queryKey,
      })
    invalidatePracticeData(queryClient, log.trickId)
  }
  return (
    <Table.Tr>
      <Table.Td>
        {log.sessionId ? (
          <Tooltip label="Open the practice session">
            <Anchor component={Link} to={sessionHref(log.sessionId)} size="sm">
              {new Date(log.performedAt).toLocaleString()}
            </Anchor>
          </Tooltip>
        ) : (
          new Date(log.performedAt).toLocaleString()
        )}
      </Table.Td>
      <Table.Td>{log.metric}</Table.Td>
      <Table.Td>
        <Group gap={6} wrap="nowrap">
          {value}
          {log.side ? <HandSideBadge side={log.side} /> : null}
        </Group>
      </Table.Td>
      <Table.Td>
        <ActionIcon
          size="sm"
          color={dangerColor}
          aria-label="Delete log"
          onClick={() => setConfirming(true)}
        >
          <DeleteIcon size={14} />
        </ActionIcon>
        <DeleteConfirmModal
          opened={confirming}
          onClose={() => setConfirming(false)}
          what="this log"
          onConfirm={remove}
        >
          <Text size="sm">
            {log.metric === 'catches' ? `${value} catches` : value}, logged{' '}
            {new Date(log.performedAt).toLocaleString()}.
          </Text>
        </DeleteConfirmModal>
      </Table.Td>
    </Table.Tr>
  )
}

/**
 * A trick's catches-per-minute rate: what a duration and a catch count
 * convert into each other at (#203). Shown with where it comes from,
 * since a rate read off the user's own runs says more than the pattern's
 * default, and editable for the juggler who knows their own tempo.
 */
function TrickRateLine({ trickId, rate }: { trickId: string; rate: TrickRate }) {
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<number | ''>('')
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: trickQueries.rate(trickId).queryKey })
    // Goal progress converts through the rate.
    invalidateGoals(queryClient)
  }
  const save = useMutation({
    mutationFn: () => setTrickRate(trickId, Number(draft)),
    onSuccess: () => {
      setEditing(false)
      invalidate()
    },
  })
  const reset = useMutation({ mutationFn: () => clearTrickRate(trickId), onSuccess: invalidate })

  if (rate.catchesPerMinute == null) return null
  return (
    <Group gap={6} wrap="nowrap">
      <Tooltip
        label={`A minute of this trick is about ${Math.round(rate.catchesPerMinute)} catches, from ${rateSourceLabel(rate)}. Runs under ${rate.minSeconds}s are too short to convert.`}
        multiline
        w={260}
      >
        <Text size="xs" c="dimmed">
          {formatRate(rate.catchesPerMinute)}, from {rateSourceLabel(rate)}
        </Text>
      </Tooltip>
      <Popover opened={editing} onChange={setEditing} position="bottom-start" trapFocus>
        <Popover.Target>
          <Button
            size="compact-xs"
            variant="subtle"
            onClick={() => {
              setDraft(Math.round(rate.catchesPerMinute ?? 0))
              setEditing((open) => !open)
            }}
          >
            {rate.manual != null ? 'Change' : 'Set your rate'}
          </Button>
        </Popover.Target>
        <Popover.Dropdown>
          <Stack gap="xs">
            <NumberInput
              size="xs"
              label="Catches per minute"
              description="Your own tempo for this trick, used instead of the pattern's"
              value={draft}
              onChange={(v) => setDraft(typeof v === 'number' ? v : '')}
              min={10}
              max={1200}
              allowDecimal={false}
              w={220}
            />
            <Group gap={6}>
              <Button
                size="compact-xs"
                onClick={() => save.mutate()}
                loading={save.isPending}
                disabled={draft === ''}
              >
                Save
              </Button>
              {rate.manual != null ? (
                <Button
                  size="compact-xs"
                  variant="subtle"
                  onClick={() => {
                    reset.mutate()
                    setEditing(false)
                  }}
                  loading={reset.isPending}
                >
                  Use the default again
                </Button>
              ) : null}
            </Group>
            {save.isError ? (
              <Text size="xs" c={dangerColor}>
                {(save.error as Error).message}
              </Text>
            ) : null}
          </Stack>
        </Popover.Dropdown>
      </Popover>
    </Group>
  )
}

/** "359 catches" or "1m 51s": a record value with what it measures. */
const recordValue = (metric: Metric, value: number, decimals = 0) =>
  `${formatMetricValue(metric, value, decimals)}${metric === 'catches' ? ' catches' : ''}`

/**
 * One reading per metric the trick has logs in, side by side: "127.3
 * catches · 44s". Means and totals stay apart, since a run logged both
 * ways is in both and adding them up would count it twice.
 */
function perMetric(stats: MetricStats[], read: (s: MetricStats) => string | null) {
  return stats
    .map(read)
    .filter((v) => v != null)
    .join(' · ')
}

/**
 * A trick's records as one card: catches and time are two readings of a
 * run (#203), so the best is the longer run on the rate's scale, with its
 * reading in the other metric beside it.
 */
function TrickRecordCard({
  stats,
  pattern,
  patternTrickCount,
  rate,
}: {
  stats: MetricStats[]
  pattern?: MetricStats[]
  patternTrickCount?: number
  rate?: TrickRate
}) {
  const bestLabel = (records: MetricStats[]) => {
    const best = bestRun(records, rate)
    if (best == null) {
      // No rate to compare them by: both bests, as measured.
      return perMetric(records, (s) => (s.best != null ? recordValue(s.metric, s.best) : null))
    }
    const estimate = estimateLabel(best.metric, best.value, rate)
    return `${recordValue(best.metric, best.value)}${estimate ? ` (${estimate})` : ''}`
  }
  const lastPracticed = stats
    .map((s) => s.lastPracticedAt)
    .filter((at) => at != null)
    .sort()
    .at(-1)
  return (
    <Stack
      gap={2}
      p="xs"
      w={{ base: '100%', sm: 'fit-content' }}
      miw={{ sm: 260 }}
      style={{ border: '1px solid var(--mantine-color-default-border)', borderRadius: 4 }}
    >
      {hasRate(rate) && bestRun(stats, rate) != null && stats.length > 1 ? (
        <Tooltip
          label={`The longer of your best count and best time, compared at ${formatRate(rate.catchesPerMinute)}, ${rateSourceLabel(rate)}`}
        >
          <Text size="xs">Best: {bestLabel(stats)}</Text>
        </Tooltip>
      ) : (
        <Text size="xs">Best: {bestLabel(stats) || 'n/a'}</Text>
      )}
      <Text size="xs">
        Mean:{' '}
        {perMetric(stats, (s) =>
          s.mean != null ? recordValue(s.metric, s.mean, s.metric === 'duration' ? 0 : 1) : null,
        ) || 'n/a'}
      </Text>
      <Text size="xs">
        Total:{' '}
        {perMetric(stats, (s) =>
          s.totalValue != null ? recordValue(s.metric, s.totalValue) : null,
        ) || `${stats.reduce((n, s) => n + s.totalAttempts, 0)} logs`}
      </Text>
      {stats.some((s) => s.longestRun != null) ? (
        <Text size="xs">
          Longest run:{' '}
          {perMetric(stats, (s) =>
            s.longestRun != null ? recordValue(s.metric, s.longestRun) : null,
          )}
        </Text>
      ) : null}
      {pattern?.some((p) => p.best != null) && patternTrickCount ? (
        <Tooltip label={`Best over all ${patternTrickCount} of your tricks for this pattern`}>
          <Text size="xs" c="dimmed">
            Pattern best: {bestLabel(pattern)}
          </Text>
        </Tooltip>
      ) : null}
      <Text size="xs" c="dimmed">
        Last practiced: {lastPracticed ? new Date(lastPracticed).toLocaleDateString() : 'never'}
      </Text>
    </Stack>
  )
}

/** The current user's practice on one trick: quick log, records, goals, and recent logs. */
export function TrickProgress({
  trickId,
  props,
  siteswap,
}: {
  trickId: string
  props?: number | null
  siteswap?: string | null
}) {
  const statsQuery = useQuery(trickQueries.stats(trickId))
  // The record over every trick of the user's that shares this pattern,
  // shown beside the per-trick one. Only there when they keep more than
  // one trick for the pattern.
  const patternQuery = useQuery({
    ...trickQueries.pattern(trickId),
    enabled: Boolean(siteswap),
  })
  // The rate that reads one metric in the other: shown with the records
  // and used for the estimate behind each.
  const rateQuery = useQuery(trickQueries.rate(trickId))
  const goalsQuery = useQuery(goalQueries.forTrick(trickId))
  const logsQuery = useQuery(trickQueries.logs(trickId))

  const stats = statsQuery.data ?? []

  return (
    <>
      <Stack gap={4} data-tour="log-practice">
        <Group gap={4}>
          <Text size="sm" fw={500}>
            Log practice
          </Text>
          <HelpLink
            topic="practice"
            label="What a log is, how sessions group them, and the records they add up to"
          />
        </Group>
        <LogPracticeForm trickId={trickId} siteswap={siteswap ?? null} />
      </Stack>

      <Stack gap={4}>
        <Text size="sm" fw={500}>
          Records
        </Text>
        {rateQuery.data ? <TrickRateLine trickId={trickId} rate={rateQuery.data} /> : null}
        {stats.length === 0 ? (
          <Text size="xs" c="dimmed">
            No logs yet.
          </Text>
        ) : (
          <TrickRecordCard
            stats={stats}
            pattern={patternQuery.data?.stats}
            patternTrickCount={patternQuery.data?.trickCount}
            rate={rateQuery.data}
          />
        )}
      </Stack>

      <Stack gap={4} data-tour="goals">
        <Group gap={4}>
          <Text size="sm" fw={500}>
            Goals
          </Text>
          <HelpLink
            topic="goals"
            label="Goals read from your logs, and goals you tick off yourself"
          />
        </Group>
        {sortGoals(goalsQuery.data ?? [], 'completion').map((g) => (
          <GoalRow key={g.id} goal={g} />
        ))}
        <GoalPresets trickId={trickId} props={props} goals={goalsQuery.data ?? []} />
        <CreateGoalForm trickId={trickId} siteswap={siteswap ?? null} />
      </Stack>

      <Stack gap={4}>
        <Text size="sm" fw={500}>
          Recent logs
        </Text>
        {logsQuery.data && logsQuery.data.length > 0 ? (
          <Table.ScrollContainer minWidth={400}>
            <Table verticalSpacing={4}>
              <Table.Tbody>
                {logsQuery.data.map((l) => (
                  <LogRow key={l.id} log={l} />
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        ) : (
          <Text size="xs" c="dimmed">
            No logs yet.
          </Text>
        )}
      </Stack>
    </>
  )
}
