import {
  ActionIcon,
  Anchor,
  Badge,
  Button,
  Checkbox,
  Collapse,
  Group,
  Menu,
  NumberInput,
  Paper,
  Popover,
  Progress,
  SegmentedControl,
  Select,
  Stack,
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
  EditIcon,
  GoalIcon,
  PlateauIcon,
  PracticeLogIcon,
  ProgressionIcon,
  TrickListsIcon,
  UndoIcon,
} from '../icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { lazy, useState } from 'react'
import { Link } from 'react-router-dom'
import { errorMessage } from '../api/auth'
import { trickQueries } from '../api/tricks'
import { addGoalToList, listQueries, removeGoalFromList } from '../api/lists'
import { createGoal, deleteGoal, goalQueries, unachieveGoal } from '../api/goals'
import { clearTrickRate, setTrickRate } from '../api/rate'
import type { Goal, GoalStat, Metric, MetricStats, PracticeLog, TrickRate } from '../api/types'
import { uuidv7 } from '../lib/uuid'
import { formatMetricValue } from '../lib/duration'
import {
  bestRun,
  defaultRate,
  estimateLabel,
  formatPerSecondRate,
  formatRate,
  hasRate,
  rateSourceLabel,
  rateWarning,
} from '../lib/rate'
import { listHref } from '../lib/routes'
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
import { dailyBests, plateau, primaryMetric } from '../lib/progression'
import { invalidateGoals } from '../lib/invalidate'
import { HandSidePicker } from './HandSide'
import { LogsTable } from './PracticeLogTable'
import { GoalAchieveButton } from './GoalAchieveButton'
import { EditGoalModal } from './EditGoalModal'
import { MilestoneMark } from './MilestoneMark'
import { HelpLink } from './HelpLink'
import { JugglingLoaderSuspense } from './JugglingLoader'
import { LogPracticeForm } from './LogPracticeForm'
import { ListIcon } from './ListIcon'
import { MetricValueInput } from './MetricValueInput'
import { NewListModal } from './ListForm'
import {
  accentColor,
  achievedColor,
  dangerColor,
  openGoalColor,
  plateauColor,
  themeVar,
  warningTextColor,
} from '../colors'

// recharts is big, so the chart loads when it is first opened.
const TrickProgressionChart = lazy(() =>
  import('./charts/TrickProgressionChart').then((m) => ({ default: m.TrickProgressionChart })),
)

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
        <Tooltip label={on ? `On ${on.name}` : 'Put this goal on a list'}>
          <Menu.Target>
            <ActionIcon
              size="sm"
              variant={on ? 'light' : 'subtle'}
              aria-label="List"
              data-tour="goal-lists"
              data-tour-goal={goal.id}
            >
              {on ? <ListIcon name={on.icon} size={14} /> : <TrickListsIcon size={14} />}
            </ActionIcon>
          </Menu.Target>
        </Tooltip>
        <Menu.Dropdown>
          <Menu.Label>On a list</Menu.Label>
          {lists.map((l) => {
            const member = l.id === goal.listId
            return (
              <Menu.Item
                key={l.id}
                leftSection={<ListIcon name={l.icon} size={14} />}
                rightSection={<Checkbox.Indicator size="xs" radius="xl" checked={member} />}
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
  const [editing, setEditing] = useState(false)

  const { achieved } = goal
  const stat = isStatGoal(goal)
  const current = goalCurrent(goal)

  return (
    <Stack gap={4}>
      <Group justify="space-between" wrap="nowrap">
        <Group gap={6} wrap="nowrap" miw={0}>
          {goal.milestone ? <MilestoneMark /> : null}
          {stat ? null : (
            <Tooltip label="A custom goal: only you tick it off">
              <CustomGoalIcon size={14} style={{ flexShrink: 0 }} aria-label="Custom goal" />
            </Tooltip>
          )}
          <Text size="sm" fw={goal.milestone ? 700 : undefined}>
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
          <Tooltip label="Edit goal">
            <ActionIcon size="sm" aria-label="Edit goal" onClick={() => setEditing(true)}>
              <EditIcon size={14} />
            </ActionIcon>
          </Tooltip>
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
      {editing ? <EditGoalModal goal={goal} opened onClose={() => setEditing(false)} /> : null}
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
        : createGoal({ ...common, metric, stat, target: Number(target) })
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
      {/* Says what this row is for: it takes the same kind of value as the
          log form above, which is easy to type into by mistake. */}
      <Group gap={4} wrap="nowrap">
        <GoalIcon size={14} aria-hidden />
        <Text size="xs" fw={500}>
          New goal
        </Text>
      </Group>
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
            aria-label="Statistic"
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
        leftSection={<GoalIcon size={14} />}
        onClick={() => mutation.mutate()}
        loading={mutation.isPending}
        disabled={!ready}
      >
        Add goal
      </Button>
    </Group>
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
  // Typed per minute or per second, whichever the user thinks in; a
  // records site lists catches per second.
  const [unit, setUnit] = useState<'min' | 's'>('min')
  const [draft, setDraft] = useState<number | ''>('')
  const toDraft = (perMinute: number) =>
    unit === 'min' ? Math.round(perMinute) : Math.round((perMinute / 60) * 100) / 100
  const draftPerMinute = draft === '' ? null : unit === 'min' ? draft : draft * 60
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: trickQueries.rate(trickId).queryKey })
    // Goal progress converts through the rate.
    invalidateGoals(queryClient)
  }
  const save = useMutation({
    mutationFn: () => setTrickRate(trickId, draftPerMinute!),
    // The error shows beside the editor, which keeps the draft.
    meta: { showsError: true },
    onSuccess: () => {
      setEditing(false)
      invalidate()
    },
  })
  const reset = useMutation({ mutationFn: () => clearTrickRate(trickId), onSuccess: invalidate })
  const fallback = defaultRate(rate)
  const warning = draftPerMinute != null ? rateWarning(draftPerMinute, rate) : null

  return (
    <Group gap={6} wrap="nowrap">
      {rate.catchesPerMinute != null ? (
        <Tooltip
          label={`A minute of this trick is about ${Math.round(rate.catchesPerMinute)} catches (${formatPerSecondRate(rate.catchesPerMinute)}), from ${rateSourceLabel(rate)}. Runs under ${rate.minSeconds}s are too short to convert.`}
          multiline
          w={260}
        >
          <Text size="xs" c="dimmed">
            {formatRate(rate.catchesPerMinute)}, from {rateSourceLabel(rate)}
          </Text>
        </Tooltip>
      ) : (
        <Text size="xs" c="dimmed">
          No rate to convert catches and time with yet
        </Text>
      )}
      <Popover opened={editing} onChange={setEditing} position="bottom-start" trapFocus>
        <Popover.Target>
          <Button
            size="compact-xs"
            variant="subtle"
            onClick={() => {
              setDraft(rate.catchesPerMinute != null ? toDraft(rate.catchesPerMinute) : '')
              setEditing((open) => !open)
            }}
          >
            {rate.manual != null ? 'Change' : 'Set your rate'}
          </Button>
        </Popover.Target>
        <Popover.Dropdown>
          <Stack gap="xs" w={300}>
            <Group gap="xs" align="flex-end" wrap="nowrap">
              <NumberInput
                size="xs"
                label="Your rate"
                description="Your own tempo for this trick"
                value={draft}
                onChange={(v) => setDraft(typeof v === 'number' ? v : '')}
                min={unit === 'min' ? 10 : 0.17}
                max={unit === 'min' ? 1200 : 20}
                decimalScale={unit === 'min' ? 0 : 2}
                flex={1}
              />
              <SegmentedControl
                size="xs"
                aria-label="Catches per"
                value={unit}
                onChange={(u) => {
                  const next = u as 'min' | 's'
                  if (draft !== '')
                    setDraft(
                      next === 'min'
                        ? Math.round(draft * 60)
                        : Math.round((draft / 60) * 100) / 100,
                    )
                  setUnit(next)
                }}
                data={[
                  { value: 'min', label: '/min' },
                  { value: 's', label: '/s' },
                ]}
              />
            </Group>
            {warning ? (
              <Text size="xs" c={warningTextColor}>
                {warning}
              </Text>
            ) : null}
            {rate.runs != null ? (
              <Group gap={4} wrap="nowrap">
                <Text size="xs" c="dimmed">
                  Your{' '}
                  {rate.runsMeasured === 1
                    ? 'timed run shows'
                    : `${rate.runsMeasured} timed runs show`}{' '}
                  {unit === 'min' ? formatRate(rate.runs) : formatPerSecondRate(rate.runs)}
                </Text>
                <Button
                  size="compact-xs"
                  variant="subtle"
                  onClick={() => setDraft(toDraft(rate.runs!))}
                >
                  Use it
                </Button>
              </Group>
            ) : null}
            <Group gap={6}>
              <Button
                size="compact-xs"
                onClick={() => save.mutate()}
                loading={save.isPending}
                disabled={draftPerMinute == null}
              >
                Save
              </Button>
              {rate.manual != null && fallback != null ? (
                <Tooltip label={`Drop your own rate and go back to the one ${fallback.from} gives`}>
                  <Button
                    size="compact-xs"
                    variant="subtle"
                    onClick={() => {
                      reset.mutate()
                      setEditing(false)
                    }}
                    loading={reset.isPending}
                  >
                    Use the default (
                    {unit === 'min'
                      ? formatRate(fallback.perMinute)
                      : formatPerSecondRate(fallback.perMinute)}
                    )
                  </Button>
                </Tooltip>
              ) : rate.manual != null ? (
                <Button
                  size="compact-xs"
                  variant="subtle"
                  onClick={() => {
                    reset.mutate()
                    setEditing(false)
                  }}
                  loading={reset.isPending}
                >
                  Clear (no rate then)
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
  logs,
  pattern,
  patternTrickCount,
  rate,
}: {
  stats: MetricStats[]
  logs: PracticeLog[]
  pattern?: MetricStats[]
  patternTrickCount?: number
  rate?: TrickRate
}) {
  const day = (at: string | null) => (at ? `, ${new Date(at).toLocaleDateString()}` : '')
  // The best with the day it was set: "359 catches (~ 1m 53s), 22/10/2026".
  const bestLabel = (records: MetricStats[]) => {
    const best = bestRun(records, rate)
    if (best == null) {
      // No rate to compare them by: both bests, as measured.
      return perMetric(records, (s) =>
        s.best != null ? `${recordValue(s.metric, s.best)}${day(s.bestAt)}` : null,
      )
    }
    const estimate = estimateLabel(best.metric, best.value, rate)
    const at = records.find((s) => s.metric === best.metric)?.bestAt ?? null
    return `${recordValue(best.metric, best.value)}${estimate ? ` (${estimate})` : ''}${day(at)}`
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
      <Tooltip label="The middle of your last 10 logs: where you are now, which one fluke or dropped start barely moves">
        <Text size="xs">
          Recent:{' '}
          {perMetric(stats, (s) =>
            s.recentMedian != null ? recordValue(s.metric, s.recentMedian) : null,
          ) || 'n/a'}
        </Text>
      </Tooltip>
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
      <PlateauBadge logs={logs} rate={rate} />
    </Stack>
  )
}

/**
 * A flag on a trick whose record has stood for weeks of practice without
 * the days climbing towards it (#276): a cue to practise it differently.
 */
function PlateauBadge({ logs, rate }: { logs: PracticeLog[]; rate?: TrickRate }) {
  const metric = primaryMetric(logs)
  const flat = plateau(dailyBests(logs, metric, rate))
  if (!flat) return null
  return (
    <Tooltip
      label={`Your record of ${recordValue(metric, flat.record)} has stood since ${flat.since.toLocaleDateString()}, over ${flat.daysPractised} days of practice. Time to change how you practise it: shorter runs at a higher bar, a variation, or a break.`}
      multiline
      w={280}
    >
      <Badge
        color={plateauColor}
        leftSection={<PlateauIcon size={10} />}
        style={{ alignSelf: 'flex-start' }}
        mt={4}
      >
        Plateau
      </Badge>
    </Tooltip>
  )
}

/** How many of a trick's logs to fetch: the history the progression chart draws. */
const LOG_HISTORY = 500

/** How many of a trick's logs show under its log form before "Show all". */
const RECENT_LOGS = 5

/** The newest few logs, under the form that adds them, with the rest a click away. */
function RecentLogs({ logs }: { logs: PracticeLog[] }) {
  const [all, setAll] = useState(false)
  if (logs.length === 0) return null
  const shown = all ? logs : logs.slice(0, RECENT_LOGS)
  return (
    <Stack gap={2}>
      <LogsTable logs={shown} />
      {logs.length > RECENT_LOGS ? (
        <Button
          size="compact-xs"
          variant="subtle"
          onClick={() => setAll((a) => !a)}
          style={{ alignSelf: 'flex-start' }}
        >
          {all ? 'Show fewer' : `Show all ${logs.length} logs`}
        </Button>
      ) : null}
    </Stack>
  )
}

/** The current user's practice on one trick: quick log and its recent logs, records, and goals. */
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
  // Enough history for the progression chart and plateau check, not just the recent logs.
  const logsQuery = useQuery(trickQueries.logs(trickId, LOG_HISTORY))
  const [chartOpen, setChartOpen] = useState(false)

  const stats = statsQuery.data ?? []
  const logs = logsQuery.data ?? []

  return (
    <>
      {/* Tinted, to tell it apart from the goal form below, which takes
          the same kind of value. */}
      <Paper p="sm" radius="md" bg={themeVar(accentColor, 'light')} data-tour="log-practice">
        <Stack gap={4}>
          <Group gap={4}>
            <PracticeLogIcon size={16} aria-hidden />
            <Text size="sm" fw={500}>
              Log practice
            </Text>
            <HelpLink
              topic="practice"
              label="What a log is, how sessions group them, and the records they add up to"
            />
          </Group>
          <LogPracticeForm trickId={trickId} siteswap={siteswap ?? null} />
          <RecentLogs logs={logs} />
        </Stack>
      </Paper>

      <Stack gap={4}>
        <Group gap={4} justify="space-between" w={{ base: '100%', sm: 'fit-content' }}>
          <Text size="sm" fw={500}>
            Records
          </Text>
          {logs.length > 0 ? (
            <Button
              size="compact-xs"
              variant={chartOpen ? 'light' : 'subtle'}
              leftSection={<ProgressionIcon size={12} />}
              onClick={() => setChartOpen((o) => !o)}
              aria-expanded={chartOpen}
            >
              Progress
            </Button>
          ) : null}
        </Group>
        {rateQuery.data ? <TrickRateLine trickId={trickId} rate={rateQuery.data} /> : null}
        {stats.length === 0 ? (
          <Text size="xs" c="dimmed">
            No logs yet.
          </Text>
        ) : (
          <TrickRecordCard
            stats={stats}
            logs={logs}
            pattern={patternQuery.data?.stats}
            patternTrickCount={patternQuery.data?.trickCount}
            rate={rateQuery.data}
          />
        )}
        <Collapse expanded={chartOpen}>
          {chartOpen ? (
            <JugglingLoaderSuspense message="Loading chart...">
              <TrickProgressionChart
                logs={logs}
                rate={rateQuery.data}
                goals={goalsQuery.data}
                truncated={logs.length >= LOG_HISTORY}
              />
            </JugglingLoaderSuspense>
          ) : null}
        </Collapse>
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
    </>
  )
}
