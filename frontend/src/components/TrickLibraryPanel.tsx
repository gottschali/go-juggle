import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Button,
  Group,
  Loader,
  NumberInput,
  Progress,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/icons/ArrowLeft'
import { EyeIcon } from '@phosphor-icons/react/dist/icons/Eye'
import { FlagIcon } from '@phosphor-icons/react/dist/icons/Flag'
import { GearSixIcon } from '@phosphor-icons/react/dist/icons/GearSix'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/icons/PencilSimple'
import { TrashIcon } from '@phosphor-icons/react/dist/icons/Trash'
import { XIcon } from '@phosphor-icons/react/dist/icons/X'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { achieveGoal, createGoal, deleteGoal, fetchGoalsForTrick } from '../api/goals'
import { deletePracticeLog, fetchTrickLogs, fetchTrickStats } from '../api/practice'
import { assignTag, createTag, fetchTags, fetchTagsForTrick, removeTag } from '../api/tags'
import { createTrick, deleteTrick, fetchTricks, renameTrick } from '../api/tricks'
import type { Comparator, Goal, GoalStat, Metric, MetricStats, PracticeLog, Tag, Trick } from '../api/types'
import { tagColor } from '../lib/tagColor'
import { uuidv7 } from '../lib/uuid'
import { CreatableSelect } from './CreatableSelect'
import { LogPracticeForm } from './LogPracticeForm'
import { ManageTagsModal } from './ManageTagsModal'
import { RequireSession } from './RequireSession'

function TrickTags({ trick }: { trick: Trick }) {
  const queryClient = useQueryClient()

  const assignedQuery = useQuery({
    queryKey: ['trick-tags', trick.id],
    queryFn: () => fetchTagsForTrick(trick.id),
  })
  const allTagsQuery = useQuery({ queryKey: ['tags'], queryFn: fetchTags })

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['trick-tags', trick.id] })
    queryClient.invalidateQueries({ queryKey: ['tags'] })
  }

  const assignMutation = useMutation({
    mutationFn: (tagId: string) => assignTag(trick.id, tagId),
    onSuccess: invalidate,
  })
  const removeMutation = useMutation({
    mutationFn: (tagId: string) => removeTag(trick.id, tagId),
    onSuccess: invalidate,
  })
  const createAndAssignMutation = useMutation({
    mutationFn: async (name: string) => {
      const tag = await createTag(uuidv7(), name)
      await assignTag(trick.id, tag.id)
    },
    onSuccess: invalidate,
  })

  const assigned = assignedQuery.data ?? []
  const assignedIds = new Set(assigned.map((t) => t.id))
  const available = (allTagsQuery.data ?? []).filter((t: Tag) => !assignedIds.has(t.id))

  return (
    <Stack gap={4}>
      <Group gap={4} wrap="wrap">
        {assigned.map((tag) => (
          <Badge
            key={tag.id}
            variant="light"
            color={tagColor(tag.id)}
            rightSection={
              <ActionIcon
                size="xs"
                variant="transparent"
                color="gray"
                aria-label={`Remove ${tag.name}`}
                onClick={() => removeMutation.mutate(tag.id)}
              >
                <XIcon size={10} />
              </ActionIcon>
            }
          >
            {tag.name}
          </Badge>
        ))}
      </Group>
      <CreatableSelect
        placeholder="Add tag"
        size="xs"
        data={available.map((t: Tag) => ({ value: t.id, label: t.name }))}
        value={null}
        onSelect={(tagId) => assignMutation.mutate(tagId)}
        onCreate={(name) => createAndAssignMutation.mutate(name)}
        creating={createAndAssignMutation.isPending}
      />
    </Stack>
  )
}

function TrickRow({ trick }: { trick: Trick }) {
  const queryClient = useQueryClient()
  const deleteMutation = useMutation({
    mutationFn: () => deleteTrick(trick.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['tricks'] }),
  })

  return (
    <Table.Tr>
      <Table.Td>
        <Anchor component={Link} to={`?trick=${trick.id}`} fw={500}>
          {trick.name ?? <Text component="span" c="dimmed" fs="italic">(unnamed)</Text>}
        </Anchor>
      </Table.Td>
      <Table.Td>
        <TrickTags trick={trick} />
      </Table.Td>
      <Table.Td>
        <Group gap={4} wrap="nowrap">
          <Tooltip label="View details">
            <ActionIcon
              component={Link}
              to={`?trick=${trick.id}`}
              variant="subtle"
              aria-label={`View ${trick.name ?? trick.id}`}
            >
              <EyeIcon size={16} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label="Delete trick">
            <ActionIcon
              color="red"
              variant="subtle"
              aria-label={`Delete ${trick.name ?? trick.id}`}
              onClick={() => deleteMutation.mutate()}
              loading={deleteMutation.isPending}
            >
              <TrashIcon size={16} />
            </ActionIcon>
          </Tooltip>
        </Group>
      </Table.Td>
    </Table.Tr>
  )
}

function goalProgressLabel(stat: string, value: number): string {
  if (stat === 'consistency') return `${(value * 100).toFixed(0)}%`
  if (stat === 'mean') return value.toFixed(1)
  return String(Math.round(value))
}

function GoalRow({ goal, stats }: { goal: Goal; stats: MetricStats[] }) {
  const queryClient = useQueryClient()
  const [confirmingAchieve, setConfirmingAchieve] = useState(false)
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['goals', goal.trickId] })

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
        : goal.stat === 'consistency'
          ? metricStats?.consistency
          : goal.metric === 'qualify'
            ? metricStats?.totalAttempts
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
          {goal.stat} {goal.comparator === 'gte' ? '≥' : '≤'} {goal.target} {goal.metric}
          {current != null ? ` (now ${goalProgressLabel(goal.stat, current)})` : ' (no data yet)'}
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
  const [comparator] = useState<Comparator>('gte')
  const [target, setTarget] = useState<number | ''>('')

  const mutation = useMutation({
    mutationFn: () =>
      createGoal({ id: uuidv7(), trickId, metric, stat, comparator, target: Number(target) }),
    onSuccess: () => {
      setTarget('')
      queryClient.invalidateQueries({ queryKey: ['goals', trickId] })
    },
  })

  return (
    <Group gap={4} wrap="nowrap">
      <Select
        size="xs"
        value={metric}
        onChange={(v) => {
          const m = (v ?? 'catches') as Metric
          setMetric(m)
          if (m === 'qualify') setStat('consistency')
          else if (stat === 'consistency') setStat('best')
        }}
        data={[
          { value: 'catches', label: 'Catches' },
          { value: 'duration', label: 'Duration' },
          { value: 'qualify', label: 'Qualify' },
        ]}
        w={110}
      />
      <Select
        size="xs"
        value={stat}
        onChange={(v) => setStat((v ?? 'best') as GoalStat)}
        data={
          metric === 'qualify'
            ? [{ value: 'consistency', label: 'Consistency' }]
            : [
                { value: 'best', label: 'Best' },
                { value: 'mean', label: 'Mean' },
                { value: 'total', label: 'Total' },
              ]
        }
        w={110}
      />
      <NumberInput size="xs" placeholder="Target" value={target} onChange={(v) => setTarget(typeof v === 'number' ? v : '')} w={90} />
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
  const value = log.maxValue ?? log.successes
  return (
    <Table.Tr>
      <Table.Td>{new Date(log.performedAt).toLocaleString()}</Table.Td>
      <Table.Td>{log.metric}</Table.Td>
      <Table.Td>{log.metric === 'qualify' ? (log.successes ? 'Qualified' : 'Missed') : value}</Table.Td>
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

/** Trick detail: goals + progress, personal records, and recent logs, reached via ?trick=<id>. */
function TrickDetailTitle({ trick }: { trick: Trick }) {
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(trick.name ?? '')

  const renameMutation = useMutation({
    mutationFn: (newName: string) => renameTrick(trick.id, newName),
    onSuccess: () => {
      setEditing(false)
      queryClient.invalidateQueries({ queryKey: ['tricks'] })
    },
  })

  if (editing) {
    return (
      <Group gap={4} wrap="nowrap">
        <TextInput size="sm" value={name} onChange={(e) => setName(e.currentTarget.value)} autoFocus />
        <Button size="xs" onClick={() => renameMutation.mutate(name)} loading={renameMutation.isPending} disabled={!name.trim()}>
          Save
        </Button>
        <Button size="xs" variant="subtle" onClick={() => setEditing(false)}>
          Cancel
        </Button>
      </Group>
    )
  }

  return (
    <Group gap={4}>
      <Title order={4}>{trick.name ?? '(unnamed)'}</Title>
      <ActionIcon size="sm" variant="subtle" aria-label="Rename trick" onClick={() => setEditing(true)}>
        <PencilSimpleIcon size={14} />
      </ActionIcon>
    </Group>
  )
}

function TrickStatCard({ stats }: { stats: MetricStats }) {
  return (
    <Stack gap={2} p="xs" style={{ border: '1px solid var(--mantine-color-default-border)', borderRadius: 4 }}>
      <Text size="xs" fw={600} tt="capitalize">
        {stats.metric}
      </Text>
      <Text size="xs">Best: {stats.best ?? 'n/a'}</Text>
      <Text size="xs">Mean: {stats.mean?.toFixed(1) ?? 'n/a'}</Text>
      {stats.consistency != null ? <Text size="xs">Consistency: {(stats.consistency * 100).toFixed(0)}%</Text> : null}
      <Text size="xs">Total: {stats.totalValue != null ? stats.totalValue.toFixed(0) : stats.totalAttempts}</Text>
      {stats.longestRun != null ? <Text size="xs">Longest run: {stats.longestRun.toFixed(0)}</Text> : null}
      <Text size="xs" c="dimmed">
        Last practiced: {stats.lastPracticedAt ? new Date(stats.lastPracticedAt).toLocaleDateString() : 'never'}
      </Text>
    </Stack>
  )
}

function TrickDetail({ trickId, onBack }: { trickId: string; onBack: () => void }) {
  const tricksQuery = useQuery({ queryKey: ['tricks'], queryFn: fetchTricks })
  const trick = tricksQuery.data?.find((t) => t.id === trickId)

  const statsQuery = useQuery({ queryKey: ['trick-stats', trickId], queryFn: () => fetchTrickStats(trickId) })
  const goalsQuery = useQuery({ queryKey: ['goals', trickId], queryFn: () => fetchGoalsForTrick(trickId) })
  const logsQuery = useQuery({ queryKey: ['trick-logs', trickId], queryFn: () => fetchTrickLogs(trickId) })

  const stats = statsQuery.data ?? []

  return (
    <Stack gap="sm">
      <Group gap="xs">
        <ActionIcon variant="subtle" aria-label="Back to trick list" onClick={onBack}>
          <ArrowLeftIcon size={16} />
        </ActionIcon>
        {trick ? <TrickDetailTitle trick={trick} /> : <Title order={4}>(unnamed)</Title>}
      </Group>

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
    </Stack>
  )
}

function TrickLibrary() {
  const queryClient = useQueryClient()
  const [newTrickName, setNewTrickName] = useState('')
  const [manageTagsOpened, setManageTagsOpened] = useState(false)

  const tricksQuery = useQuery({ queryKey: ['tricks'], queryFn: fetchTricks })

  const createMutation = useMutation({
    mutationFn: (name: string) => createTrick(uuidv7(), name),
    onSuccess: () => {
      setNewTrickName('')
      queryClient.invalidateQueries({ queryKey: ['tricks'] })
    },
  })

  return (
    <Stack gap="sm">
      <Group justify="space-between">
        <Title order={4}>Your tricks</Title>
        <Button size="xs" variant="subtle" leftSection={<GearSixIcon size={14} />} onClick={() => setManageTagsOpened(true)}>
          Manage tags
        </Button>
      </Group>

      <ManageTagsModal opened={manageTagsOpened} onClose={() => setManageTagsOpened(false)} />

      <Group gap="xs" wrap="nowrap">
        <TextInput
          placeholder="Trick name (e.g. 3 ball cascade)"
          value={newTrickName}
          onChange={(e) => setNewTrickName(e.currentTarget.value)}
          flex={1}
        />
        <Button
          onClick={() => createMutation.mutate(newTrickName.trim())}
          disabled={!newTrickName.trim()}
          loading={createMutation.isPending}
        >
          Add trick
        </Button>
      </Group>
      {createMutation.isError ? (
        <Alert color="red" title="Could not add trick">
          {(createMutation.error as Error).message}
        </Alert>
      ) : null}

      {tricksQuery.isLoading ? (
        <Group gap="xs">
          <Loader size="sm" />
          <Text size="sm">Loading tricks...</Text>
        </Group>
      ) : null}
      {tricksQuery.error instanceof Error ? (
        <Alert color="red" title="Unable to load tricks">
          {tricksQuery.error.message}
        </Alert>
      ) : null}

      {tricksQuery.data && tricksQuery.data.length > 0 ? (
        <Table verticalSpacing="xs">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Name</Table.Th>
              <Table.Th>Tags</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {tricksQuery.data.map((trick) => (
              <TrickRow key={trick.id} trick={trick} />
            ))}
          </Table.Tbody>
        </Table>
      ) : tricksQuery.data ? (
        <Text size="sm" c="dimmed">
          No tricks yet, add one above.
        </Text>
      ) : null}
    </Stack>
  )
}

function TrickLibraryOrDetail() {
  const [searchParams, setSearchParams] = useSearchParams()
  const trickId = searchParams.get('trick')
  if (trickId) {
    return <TrickDetail trickId={trickId} onBack={() => setSearchParams({})} />
  }
  return <TrickLibrary />
}

/**
 * The trick library UI: create/rename/delete tricks and assign tags, plus
 * a per-trick detail view (goals, records, recent logs) reached via
 * ?trick=<id>. Backed by the DB-backed API (#75/#85/#87). Gated on a
 * session: shows the dev login form until one exists.
 */
export function TrickLibraryPanel() {
  return (
    <RequireSession>
      <TrickLibraryOrDetail />
    </RequireSession>
  )
}
