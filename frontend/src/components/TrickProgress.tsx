import { ActionIcon, Badge, Button, Group, NumberInput, Progress, Select, SimpleGrid, Stack, Table, Text, Tooltip } from '@mantine/core'
import { FlagIcon } from '@phosphor-icons/react/dist/icons/Flag'
import { TrashIcon } from '@phosphor-icons/react/dist/icons/Trash'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { achieveGoal, createGoal, deleteGoal, fetchGoalsForTrick } from '../api/goals'
import { deletePracticeLog, fetchTrickLogs, fetchTrickStats } from '../api/practice'
import type { Goal, GoalStat, Metric, MetricStats, PracticeLog } from '../api/types'
import { uuidv7 } from '../lib/uuid'
import { formatMetricValue } from '../lib/duration'
import { DurationInput } from './DurationInput'
import { LogPracticeForm } from './LogPracticeForm'

function goalProgressLabel(goal: Goal, value: number): string {
  return formatMetricValue(goal.metric, value, goal.stat === 'mean' ? 1 : 0)
}

function GoalRow({ goal, stats }: { goal: Goal; stats: MetricStats[] }) {
  const queryClient = useQueryClient()
  const [confirmingAchieve, setConfirmingAchieve] = useState(false)
  // The ['goals'] prefix also covers the profile's list of every goal.
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['goals'] })

  const achieveMutation = useMutation({
    mutationFn: () => achieveGoal(goal.id),
    onSuccess: () => {
      setConfirmingAchieve(false)
      invalidate()
    },
  })
  const deleteMutation = useMutation({ mutationFn: () => deleteGoal(goal.id), onSuccess: invalidate })

  const metricStats = stats.find((s) => s.metric === goal.metric)
  const current =
    goal.stat === 'best'
      ? metricStats?.best
      : goal.stat === 'mean'
        ? metricStats?.mean
        : (metricStats?.totalValue ?? metricStats?.totalAttempts)

  const achieved =
    goal.achievedAt != null ||
    (current != null && (goal.comparator === 'gte' ? current >= goal.target : current <= goal.target))
  const progressPct =
    current == null
      ? 0
      : Math.min(100, Math.max(0, goal.comparator === 'gte' ? (current / goal.target) * 100 : 100))

  return (
    <Stack gap={4}>
      <Group justify="space-between" wrap="nowrap">
        <Text size="sm">
          {goal.stat} {goal.comparator === 'gte' ? '≥' : '≤'} {formatMetricValue(goal.metric, goal.target)} {goal.metric === 'duration' ? '' : goal.metric}
          {current != null ? ` (now ${goalProgressLabel(goal, current)})` : ' (no data yet)'}
        </Text>
        <Group gap={4} wrap="nowrap">
          {achieved ? (
            <Badge color="green" leftSection={<FlagIcon size={10} />}>
              Achieved
            </Badge>
          ) : confirmingAchieve ? (
            <Group gap={4} wrap="nowrap">
              <Text size="xs" c="dimmed">
                No log recorded this -- can&apos;t be undone.
              </Text>
              <Button size="xs" color="green" onClick={() => achieveMutation.mutate()} loading={achieveMutation.isPending}>
                Confirm
              </Button>
              <Button size="xs" variant="subtle" onClick={() => setConfirmingAchieve(false)}>
                Cancel
              </Button>
            </Group>
          ) : (
            <Tooltip label="Mark achieved">
              <ActionIcon
                size="sm"
                variant="subtle"
                aria-label="Mark achieved"
                onClick={() => setConfirmingAchieve(true)}
              >
                <FlagIcon size={14} />
              </ActionIcon>
            </Tooltip>
          )}
          <Tooltip label="Delete goal">
            <ActionIcon
              size="sm"
              color="red"
              variant="subtle"
              aria-label="Delete goal"
              onClick={() => deleteMutation.mutate()}
              loading={deleteMutation.isPending}
            >
              <TrashIcon size={14} />
            </ActionIcon>
          </Tooltip>
        </Group>
      </Group>
      <Progress value={progressPct} size="sm" color={achieved ? 'green' : 'blue'} />
    </Stack>
  )
}

function CreateGoalForm({ trickId }: { trickId: string }) {
  const queryClient = useQueryClient()
  const [metric, setMetric] = useState<Metric>('catches')
  const [stat, setStat] = useState<GoalStat>('best')
  const [target, setTarget] = useState<number | ''>('')

  const mutation = useMutation({
    mutationFn: () =>
      createGoal({ id: uuidv7(), trickId, metric, stat, comparator: 'gte', target: Number(target) }),
    onSuccess: () => {
      setTarget('')
      queryClient.invalidateQueries({ queryKey: ['goals'] })
    },
  })

  return (
    <Group gap={4} wrap="nowrap">
      <Select
        size="xs"
        value={metric}
        onChange={(v) => setMetric((v ?? 'catches') as Metric)}
        data={[
          { value: 'catches', label: 'Catches' },
          { value: 'duration', label: 'Duration' },
        ]}
        w={110}
      />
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
      {metric === 'duration' ? (
        <DurationInput size="xs" value={target} onChange={setTarget} aria-label="Target" />
      ) : (
        <NumberInput size="xs" placeholder="Target" aria-label="Target" value={target} onChange={(v) => setTarget(typeof v === 'number' ? v : '')} w={90} />
      )}
      <Button size="xs" variant="light" onClick={() => mutation.mutate()} loading={mutation.isPending} disabled={target === ''}>
        Add goal
      </Button>
    </Group>
  )
}

function LogRow({ log }: { log: PracticeLog }) {
  const queryClient = useQueryClient()
  const deleteMutation = useMutation({
    mutationFn: () => deletePracticeLog(log.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['trick-logs', log.trickId] }),
  })
  return (
    <Table.Tr>
      <Table.Td>{new Date(log.performedAt).toLocaleString()}</Table.Td>
      <Table.Td>{log.metric}</Table.Td>
      <Table.Td>{log.maxValue != null ? formatMetricValue(log.metric, log.maxValue) : ''}</Table.Td>
      <Table.Td>
        <ActionIcon
          size="sm"
          color="red"
          variant="subtle"
          aria-label="Delete log"
          onClick={() => deleteMutation.mutate()}
          loading={deleteMutation.isPending}
        >
          <TrashIcon size={14} />
        </ActionIcon>
      </Table.Td>
    </Table.Tr>
  )
}

function TrickStatCard({ stats }: { stats: MetricStats }) {
  const fmt = (v: number, decimals = 0) => formatMetricValue(stats.metric, v, decimals)
  return (
    <Stack gap={2} p="xs" style={{ border: '1px solid var(--mantine-color-default-border)', borderRadius: 4 }}>
      <Text size="xs" fw={600} tt="capitalize">
        {stats.metric}
      </Text>
      <Text size="xs">Best: {stats.best != null ? fmt(stats.best) : 'n/a'}</Text>
      <Text size="xs">Mean: {stats.mean != null ? fmt(stats.mean, stats.metric === 'duration' ? 0 : 1) : 'n/a'}</Text>
      <Text size="xs">Total: {stats.totalValue != null ? fmt(stats.totalValue) : stats.totalAttempts}</Text>
      {stats.longestRun != null ? <Text size="xs">Longest run: {stats.longestRun.toFixed(0)}</Text> : null}
      <Text size="xs" c="dimmed">
        Last practiced: {stats.lastPracticedAt ? new Date(stats.lastPracticedAt).toLocaleDateString() : 'never'}
      </Text>
    </Stack>
  )
}

/** The current user's practice on one trick: quick log, records, goals, and recent logs. */
export function TrickProgress({ trickId }: { trickId: string }) {
  const statsQuery = useQuery({ queryKey: ['trick-stats', trickId], queryFn: () => fetchTrickStats(trickId) })
  const goalsQuery = useQuery({ queryKey: ['goals', trickId], queryFn: () => fetchGoalsForTrick(trickId) })
  const logsQuery = useQuery({ queryKey: ['trick-logs', trickId], queryFn: () => fetchTrickLogs(trickId) })

  const stats = statsQuery.data ?? []

  return (
    <>
      <Stack gap={4}>
        <Text size="sm" fw={500}>
          Log practice
        </Text>
        <LogPracticeForm trickId={trickId} />
      </Stack>

      <Stack gap={4}>
        <Text size="sm" fw={500}>
          Records
        </Text>
        {stats.length === 0 ? (
          <Text size="xs" c="dimmed">
            No logs yet.
          </Text>
        ) : (
          <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }} spacing="xs">
            {stats.map((s) => (
              <TrickStatCard key={s.metric} stats={s} />
            ))}
          </SimpleGrid>
        )}
      </Stack>

      <Stack gap={4}>
        <Text size="sm" fw={500}>
          Goals
        </Text>
        {(goalsQuery.data ?? []).map((g) => (
          <GoalRow key={g.id} goal={g} stats={stats} />
        ))}
        <CreateGoalForm trickId={trickId} />
      </Stack>

      <Stack gap={4}>
        <Text size="sm" fw={500}>
          Recent logs
        </Text>
        {logsQuery.data && logsQuery.data.length > 0 ? (
          <Table verticalSpacing={4}>
            <Table.Tbody>
              {logsQuery.data.map((l) => (
                <LogRow key={l.id} log={l} />
              ))}
            </Table.Tbody>
          </Table>
        ) : (
          <Text size="xs" c="dimmed">
            No logs yet.
          </Text>
        )}
      </Stack>
    </>
  )
}
