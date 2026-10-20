import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Button,
  Card,
  Group,
  Loader,
  Modal,
  Pagination,
  Popover,
  Progress,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  AddIcon,
  BackIcon,
  CompletedIcon,
  DeleteIcon,
  DragHandleIcon,
  EditIcon,
  FollowersIcon,
  ForkIcon,
  GoalIcon,
  PublicIcon,
  RemoveIcon,
  SearchIcon,
  SortDescendingIcon,
} from '../icons'
import { useDebouncedValue } from '@mantine/hooks'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { HTTPError } from 'ky'
import { useState, type MouseEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useBackNavigation } from '../hooks/useBackNavigation'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { errorMessage } from '../api/auth'
import {
  addToList,
  deleteList,
  discoverLists,
  fetchList,
  fetchListEntries,
  fetchLists,
  followList,
  forkList,
  moveInList,
  removeFromList,
  removeGoalFromList,
  unfollowList,
  updateList,
  type DiscoverSort,
  type ListFields,
} from '../api/lists'
import { createTrick, trickFieldsFromName, fetchReadableTricks, trickLabel } from '../api/tricks'
import type { Goal, GoalStat, ListEntry, Metric, TrickList } from '../api/types'
import { createGoal } from '../api/goals'
import { goalCurrent, goalSummary, invalidateGoals, isStatGoal } from '../lib/goals'
import { listOrderOptions, sortLists, type ListOrder } from '../lib/listSort'
import { CompletionProgress } from './CompletionProgress'
import { GoalAchieveButton } from './GoalAchieveButton'
import { MetricValueInput } from './MetricValueInput'
import { ShareButton } from './ShareButton'
import { HelpLink } from './HelpLink'
import { ListIcon } from './ListIcon'
import { uuidv7 } from '../lib/uuid'
import { CreatableSelect } from './CreatableSelect'
import { ListForm, NewListModal } from './ListForm'
import { PrivateBadge } from './PrivateBadge'
import { LoginButton } from './LoginButton'
import { TrickBatchActions } from './TrickBatchActions'
import { TemporaryListView } from './TemporaryListView'
import { temporaryListFromState } from '../lib/temporaryList'
import { legacyResourceHref, listHref, trickHref } from '../lib/routes'
import {
  achievedColor,
  dangerColor,
  neutralColor,
  partialColor,
  sharedColor,
  warningColor,
} from '../colors'

function VisibilityBadge({ list }: { list: TrickList }) {
  if (list.builtIn) return <Badge variant="light">Built-in</Badge>
  if (list.visibility === 'private') return <PrivateBadge />
  return (
    <Tooltip
      label={
        list.visibility === 'public'
          ? 'Public: listed for everyone to find, follow and fork'
          : 'Shared by link: anyone with the link can see it, but it is listed nowhere'
      }
    >
      <Badge variant="light" color={sharedColor} leftSection={<PublicIcon size={10} />}>
        {list.visibility === 'public' ? 'Public' : 'By link'}
      </Badge>
    </Tooltip>
  )
}

/** "3 goals, 1 achieved", or "" for a list without goals. */
function goalStats(list: TrickList): string {
  if (list.goals.length === 0) return ''
  const achieved = list.goals.filter((g) => g.achieved).length
  return `${list.goals.length} ${list.goals.length === 1 ? 'goal' : 'goals'}, ${achieved} achieved`
}

/** "12 tricks · 3 goals, 1 achieved · 3 followers · 1 fork", leaving out zero counts other than tricks. */
function listStats(list: TrickList): string {
  const parts = [`${list.itemCount} ${list.itemCount === 1 ? 'trick' : 'tricks'}`]
  const goals = goalStats(list)
  if (goals) parts.push(goals)
  if (list.followerCount > 0)
    parts.push(`${list.followerCount} ${list.followerCount === 1 ? 'follower' : 'followers'}`)
  if (list.forkCount > 0) parts.push(`${list.forkCount} ${list.forkCount === 1 ? 'fork' : 'forks'}`)
  return parts.join(' · ')
}

/** Follow / Following toggle for someone else's public list. */
function FollowButton({ list, size = 'xs' }: { list: TrickList; size?: 'xs' | 'compact-xs' }) {
  const queryClient = useQueryClient()
  const toggle = useMutation({
    mutationFn: () =>
      list.following ? unfollowList(list.id) : followList(list.id).then(() => undefined),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['lists'] })
      queryClient.invalidateQueries({ queryKey: ['lists-discover'] })
      queryClient.invalidateQueries({ queryKey: ['list', list.id] })
    },
  })
  return (
    <Button
      size={size}
      variant={list.following ? 'light' : 'filled'}
      leftSection={<FollowersIcon size={12} />}
      loading={toggle.isPending}
      onClick={(e: MouseEvent) => {
        // Cards are links: following from one must not open it.
        e.preventDefault()
        e.stopPropagation()
        toggle.mutate()
      }}
    >
      {list.following ? 'Following' : 'Follow'}
    </Button>
  )
}

export function ListCard({ list }: { list: TrickList }) {
  const loggedIn = Boolean(useCurrentUser().data)
  const canFollow = loggedIn && !list.owned && !list.builtIn
  return (
    <Card
      withBorder
      padding="sm"
      component={Link}
      to={listHref(list.id)}
      style={{ textDecoration: 'none' }}
    >
      <Stack gap={4}>
        <Group gap="xs" wrap="nowrap" justify="space-between">
          <Group gap="xs" wrap="nowrap" miw={0}>
            <ListIcon name={list.icon} />
            <Text fw={500} truncate>
              {list.name}
            </Text>
          </Group>
          {list.completed ? (
            <Badge color={achievedColor} leftSection={<CompletedIcon size={12} />}>
              Done
            </Badge>
          ) : (
            <VisibilityBadge list={list} />
          )}
        </Group>
        {list.description ? (
          <Text size="xs" c="dimmed" lineClamp={2}>
            {list.description}
          </Text>
        ) : null}
        <Group gap="xs" justify="space-between" wrap="nowrap">
          <Text size="xs" c="dimmed">
            {listStats(list)}
          </Text>
          {canFollow ? <FollowButton list={list} size="compact-xs" /> : null}
        </Group>
        {list.goals.length > 0 ? (
          <CompletionProgress
            total={list.totalCompletion}
            relative={list.relativeCompletion}
            size="sm"
            withLabel={false}
          />
        ) : null}
      </Stack>
    </Card>
  )
}

export function ListGroup({
  title,
  lists,
  empty,
  order,
  onOrderChange,
  tour,
}: {
  title: string
  lists: TrickList[]
  empty?: string
  order?: ListOrder
  onOrderChange?: (order: ListOrder) => void
  /** The guided tour's anchor for this group, when it points one out. */
  tour?: string
}) {
  if (lists.length === 0 && !empty) return null
  const shown = order ? sortLists(lists, order) : lists
  return (
    <Stack gap="xs" data-tour={tour}>
      <Group justify="space-between" gap="xs">
        <Text size="sm" fw={500}>
          {title}
        </Text>
        {order && onOrderChange && lists.length > 1 ? (
          <Select
            size="xs"
            aria-label={`Sort ${title.toLowerCase()}`}
            leftSection={<SortDescendingIcon size={14} />}
            data={listOrderOptions}
            value={order}
            onChange={(v) => v && onOrderChange(v as ListOrder)}
            allowDeselect={false}
            w={170}
          />
        ) : null}
      </Group>
      {lists.length === 0 ? (
        <Text size="sm" c="dimmed">
          {empty}
        </Text>
      ) : (
        <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }} spacing="xs">
          {shown.map((l) => (
            <ListCard key={l.id} list={l} />
          ))}
        </SimpleGrid>
      )}
    </Stack>
  )
}

const DISCOVER_PAGE_SIZE = 12

/**
 * Other users' public lists, a page at a time: the most popular (followers
 * plus forks) or the newest first, filtered by name.
 */
function DiscoverLists() {
  const [search, setSearch] = useState('')
  const [debouncedSearch] = useDebouncedValue(search.trim(), 300)
  const [sort, setSort] = useState<DiscoverSort>('popular')
  const [page, setPage] = useState(1)
  const query = useQuery({
    queryKey: ['lists-discover', debouncedSearch, sort, page],
    queryFn: () =>
      discoverLists({
        q: debouncedSearch,
        sort,
        limit: DISCOVER_PAGE_SIZE,
        offset: (page - 1) * DISCOVER_PAGE_SIZE,
      }),
    placeholderData: keepPreviousData,
  })
  const total = query.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / DISCOVER_PAGE_SIZE))

  return (
    <Stack gap="xs">
      <Group justify="space-between" align="flex-end">
        <Text size="sm" fw={500}>
          Discover public lists
        </Text>
        <Group gap="xs" wrap="nowrap">
          <TextInput
            size="xs"
            placeholder="Search by name"
            aria-label="Search public lists"
            leftSection={<SearchIcon size={14} />}
            value={search}
            onChange={(e) => {
              setSearch(e.currentTarget.value)
              setPage(1)
            }}
          />
          <SegmentedControl
            size="xs"
            value={sort}
            onChange={(v) => {
              setSort(v as DiscoverSort)
              setPage(1)
            }}
            data={[
              { value: 'popular', label: 'Popular' },
              { value: 'recent', label: 'Newest' },
            ]}
          />
        </Group>
      </Group>
      {query.isLoading ? <Loader size="sm" /> : null}
      {query.error ? (
        <Alert color={dangerColor} title="Unable to load public lists">
          {(query.error as Error).message}
        </Alert>
      ) : null}
      {query.data && query.data.lists.length === 0 ? (
        <Text size="sm" c="dimmed">
          {debouncedSearch
            ? `No public lists match "${debouncedSearch}".`
            : 'No one has shared a public list yet.'}
        </Text>
      ) : null}
      {query.data && query.data.lists.length > 0 ? (
        <SimpleGrid
          cols={{ base: 1, sm: 2, md: 3 }}
          spacing="xs"
          style={{ opacity: query.isPlaceholderData ? 0.6 : 1 }}
        >
          {query.data.lists.map((l) => (
            <ListCard key={l.id} list={l} />
          ))}
        </SimpleGrid>
      ) : null}
      {pages > 1 ? (
        <Group justify="center">
          <Pagination size="sm" total={pages} value={page} onChange={setPage} />
        </Group>
      ) : null}
    </Stack>
  )
}

function ListsOverview() {
  const [creating, setCreating] = useState(false)
  const [order, setOrder] = useState<ListOrder>('progress')
  const loggedIn = Boolean(useCurrentUser().data)
  // Without an account this is just the built-in lists.
  const listsQuery = useQuery({ queryKey: ['lists', loggedIn], queryFn: fetchLists })

  const lists = listsQuery.data ?? []
  return (
    <Stack gap="md">
      <Group justify="space-between">
        <Group gap={4}>
          <Title order={4}>Trick lists</Title>
          <HelpLink
            topic="lists"
            label="What a list is for: an order you choose, goals on its items, private or shared"
          />
        </Group>
        {loggedIn ? (
          <Button size="xs" leftSection={<AddIcon size={14} />} onClick={() => setCreating(true)}>
            New list
          </Button>
        ) : (
          <LoginButton label="Log in to make your own lists" />
        )}
      </Group>
      <NewListModal opened={creating} onClose={() => setCreating(false)} />

      {listsQuery.isLoading ? <Loader size="sm" /> : null}
      {listsQuery.error ? (
        <Alert color={dangerColor} title="Unable to load lists">
          {(listsQuery.error as Error).message}
        </Alert>
      ) : null}
      {listsQuery.data ? (
        <>
          {loggedIn ? (
            <ListGroup
              title="Your lists"
              lists={lists.filter((l) => l.owned)}
              empty="No lists yet. Create one to collect tricks, order them, and set goals on them."
              order={order}
              onOrderChange={setOrder}
            />
          ) : null}
          <ListGroup title="Following" lists={lists.filter((l) => l.following)} />
          <ListGroup title="Built-in" lists={lists.filter((l) => l.builtIn)} tour="builtin-lists" />
        </>
      ) : null}
      <DiscoverLists />
    </Stack>
  )
}

/** One goal of a list item: what it asks for, where it stands, and the way off the list. */
function EntryGoalRow({ list, goal }: { list: TrickList; goal: Goal }) {
  const queryClient = useQueryClient()
  const remove = useMutation({
    mutationFn: () => removeGoalFromList(list.id, goal.id),
    onSuccess: () => invalidateGoals(queryClient),
  })
  const current = goalCurrent(goal)
  return (
    <Stack gap={2}>
      <Group gap="xs" wrap="nowrap" justify="space-between">
        <Text size="xs" c="dimmed" truncate>
          {goalSummary(goal)}
          {current != null ? ` (now ${current})` : ''}
        </Text>
        <Group gap={4} wrap="nowrap">
          {goal.achieved ? (
            <Badge size="xs" color={achievedColor} variant="light">
              Achieved
            </Badge>
          ) : isStatGoal(goal) ? (
            <Text size="xs" c="dimmed">
              {Math.round(goal.progress * 100)}%
            </Text>
          ) : list.owned ? (
            <GoalAchieveButton goal={goal} />
          ) : null}
          {list.owned ? (
            <Tooltip label="Take this goal off the list (it stays on the trick)">
              <ActionIcon
                size="sm"
                variant="subtle"
                color={neutralColor}
                aria-label={`Take ${goalSummary(goal)} off the list`}
                onClick={() => remove.mutate()}
                loading={remove.isPending}
              >
                <RemoveIcon size={14} />
              </ActionIcon>
            </Tooltip>
          ) : null}
        </Group>
      </Group>
      <Progress
        value={goal.progress * 100}
        size="xs"
        color={goal.achieved ? achievedColor : partialColor}
      />
    </Stack>
  )
}

/** Sets a goal on one item of the list: what to reach on that trick. */
function AddEntryGoal({ list, entry }: { list: TrickList; entry: ListEntry }) {
  const queryClient = useQueryClient()
  const [opened, setOpened] = useState(false)
  const [metric, setMetric] = useState<Metric>('catches')
  const [stat, setStat] = useState<GoalStat>('best')
  const [target, setTarget] = useState<number | ''>('')
  const [error, setError] = useState<string | null>(null)
  const add = useMutation({
    mutationFn: () =>
      createGoal({
        id: uuidv7(),
        trickId: entry.trick.id,
        listId: list.id,
        metric,
        stat,
        comparator: 'gte',
        target: Number(target),
      }),
    onSuccess: () => {
      setTarget('')
      setError(null)
      setOpened(false)
      invalidateGoals(queryClient)
    },
    onError: async (err) => setError(await errorMessage(err)),
  })
  return (
    <Popover opened={opened} onChange={setOpened} position="bottom-end" shadow="md" trapFocus>
      <Popover.Target>
        <Tooltip label="Set a goal on this trick, on this list">
          <ActionIcon
            size="sm"
            variant="subtle"
            color={neutralColor}
            aria-label={`Set a goal on ${trickLabel(entry.trick)}`}
            onClick={() => setOpened((o) => !o)}
          >
            <GoalIcon size={14} />
          </ActionIcon>
        </Tooltip>
      </Popover.Target>
      <Popover.Dropdown p="xs">
        <Stack gap={6}>
          <Text size="xs" c="dimmed">
            Goal for {trickLabel(entry.trick)}
          </Text>
          <Group gap={4} wrap="wrap">
            <Select
              size="xs"
              aria-label="Stat"
              value={stat}
              onChange={(v) => setStat((v ?? 'best') as GoalStat)}
              data={[
                { value: 'best', label: 'Best' },
                { value: 'mean', label: 'Mean' },
                { value: 'total', label: 'Total' },
              ]}
              allowDeselect={false}
              w={90}
            />
            <MetricValueInput
              metric={metric}
              onMetricChange={(m) => {
                if (m !== metric) setTarget('')
                setMetric(m)
              }}
              value={target}
              onValueChange={setTarget}
              siteswap={entry.trick.siteswap}
            />
            <Button
              size="xs"
              onClick={() => add.mutate()}
              loading={add.isPending}
              disabled={target === ''}
            >
              Set goal
            </Button>
          </Group>
          {error ? (
            <Text size="xs" c={dangerColor} maw={240}>
              {error}
            </Text>
          ) : null}
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}

function EntryRow({
  list,
  entry,
  index,
  editable,
  onRemove,
}: {
  list: TrickList
  entry: ListEntry
  index: number
  editable: boolean
  onRemove: () => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: entry.trick.id,
    disabled: !editable,
  })
  return (
    <Stack
      ref={setNodeRef}
      gap={2}
      py={4}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.6 : 1,
        borderBottom: '1px solid var(--mantine-color-default-border)',
        background: 'var(--mantine-color-body)',
      }}
    >
      <Group gap="xs" wrap="nowrap">
        {editable ? (
          <ActionIcon
            variant="subtle"
            color={neutralColor}
            aria-label="Drag to reorder"
            // Touch drags need the handle to opt out of scrolling; see
            // the same note in PlanEntryList.
            style={{ cursor: 'grab', touchAction: 'none' }}
            {...attributes}
            {...listeners}
          >
            <DragHandleIcon size={16} />
          </ActionIcon>
        ) : null}
        <Text size="xs" c="dimmed" w={24} ta="right">
          {index + 1}
        </Text>
        <Anchor component={Link} to={trickHref(entry.trick.id)} size="sm" flex={1} truncate>
          {trickLabel(entry.trick)}
        </Anchor>
        {entry.trick.siteswap ? (
          <Badge variant="outline" style={{ textTransform: 'none' }}>
            {entry.trick.siteswap}
          </Badge>
        ) : null}
        {editable ? <AddEntryGoal list={list} entry={entry} /> : null}
        {editable ? (
          <Tooltip label="Remove from list">
            <ActionIcon
              size="sm"
              color={dangerColor}
              variant="subtle"
              aria-label={`Remove ${trickLabel(entry.trick)}`}
              onClick={onRemove}
            >
              <DeleteIcon size={14} />
            </ActionIcon>
          </Tooltip>
        ) : null}
      </Group>
      {entry.goals.length > 0 ? (
        <Stack gap={2} pl={editable ? 60 : 32} pr={4}>
          {entry.goals.map((g) => (
            <EntryGoalRow key={g.id} list={list} goal={g} />
          ))}
        </Stack>
      ) : null}
    </Stack>
  )
}

/** Picks any readable trick (or creates a new one by name) and appends it to the list. */
function AddTrickPicker({ listId, entries }: { listId: string; entries: ListEntry[] }) {
  const queryClient = useQueryClient()
  const tricksQuery = useQuery({ queryKey: ['tricks-readable'], queryFn: fetchReadableTricks })
  const onList = new Set(entries.map((e) => e.trick.id))
  const options = (tricksQuery.data ?? [])
    .filter((t) => !onList.has(t.id))
    .map((t) => ({ value: t.id, label: trickLabel(t) }))

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['list-entries', listId] })
    queryClient.invalidateQueries({ queryKey: ['lists'] })
  }
  const add = useMutation({
    mutationFn: (trickId: string) => addToList(listId, trickId),
    onSuccess: invalidate,
  })
  const createAndAdd = useMutation({
    mutationFn: async (name: string) => {
      const trick = await createTrick(uuidv7(), await trickFieldsFromName(name))
      await addToList(listId, trick.id)
    },
    onSuccess: () => {
      invalidate()
      queryClient.invalidateQueries({ queryKey: ['tricks'] })
      queryClient.invalidateQueries({ queryKey: ['tricks-readable'] })
    },
  })

  return (
    <CreatableSelect
      placeholder="Add a trick..."
      size="sm"
      data={options}
      value={null}
      onSelect={(id) => add.mutate(id)}
      onCreate={(name) => createAndAdd.mutate(name)}
      creating={add.isPending || createAndAdd.isPending}
    />
  )
}

function ListEntries({ list }: { list: TrickList }) {
  const loggedIn = Boolean(useCurrentUser().data)
  const queryClient = useQueryClient()
  const key = ['list-entries', list.id]
  const entriesQuery = useQuery({ queryKey: key, queryFn: () => fetchListEntries(list.id) })
  const [moveError, setMoveError] = useState<string | null>(null)
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const move = useMutation({
    mutationFn: (args: { trickId: string; after?: string; before?: string }) =>
      moveInList(list.id, args.trickId, { after: args.after, before: args.before }),
    onSuccess: (position, { trickId }) => {
      setMoveError(null)
      queryClient.setQueryData<ListEntry[]>(key, (old) =>
        old?.map((e) => (e.trick.id === trickId ? { ...e, position } : e)),
      )
    },
    onError: async (err) => {
      // A 409 means someone (another tab) reordered the list meanwhile; the
      // refetch below shows the current order to drag from.
      setMoveError(
        err instanceof HTTPError && err.response.status === 409
          ? 'The list changed elsewhere; it has been reloaded.'
          : await errorMessage(err),
      )
      queryClient.invalidateQueries({ queryKey: key })
    },
  })
  const remove = useMutation({
    mutationFn: (trickId: string) => removeFromList(list.id, trickId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: key })
      queryClient.invalidateQueries({ queryKey: ['lists'] })
    },
  })

  const entries = entriesQuery.data ?? []
  const ids = entries.map((e) => e.trick.id)

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    const from = ids.indexOf(String(active.id))
    const to = ids.indexOf(String(over.id))
    const reordered = arrayMove(entries, from, to)
    // Optimistic: show the new order now, then send the neighbours'
    // (unchanged) positions so the server can key the moved item between them.
    queryClient.setQueryData<ListEntry[]>(key, reordered)
    move.mutate({
      trickId: String(active.id),
      after: reordered[to - 1]?.position,
      before: reordered[to + 1]?.position,
    })
  }

  return (
    <Stack gap="xs">
      {list.owned ? <AddTrickPicker listId={list.id} entries={entries} /> : null}
      {loggedIn && entries.length > 0 ? (
        <Group gap="xs" data-testid="list-batch-actions">
          <Text size="sm" c="dimmed">
            All {entries.length} {entries.length === 1 ? 'trick' : 'tricks'}:
          </Text>
          <TrickBatchActions trickIds={ids} listId={list.owned ? list.id : undefined} />
        </Group>
      ) : null}
      {moveError ? (
        <Alert color={warningColor} withCloseButton onClose={() => setMoveError(null)}>
          {moveError}
        </Alert>
      ) : null}
      {entriesQuery.isLoading ? <Loader size="sm" /> : null}
      {entriesQuery.data && entries.length === 0 ? (
        <Text size="sm" c="dimmed">
          {list.owned
            ? 'No tricks yet. Add one above, or use "Save to list" on a trick page.'
            : 'This list is empty.'}
        </Text>
      ) : null}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <Stack gap={0}>
            {entries.map((entry, i) => (
              <EntryRow
                key={entry.trick.id}
                list={list}
                entry={entry}
                index={i}
                editable={list.owned}
                onRemove={() => remove.mutate(entry.trick.id)}
              />
            ))}
          </Stack>
        </SortableContext>
      </DndContext>
    </Stack>
  )
}

/** Copies the list into a new private list of the user's and opens the copy. */
function ForkButton({ list }: { list: TrickList }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const fork = useMutation({
    mutationFn: () => forkList(list.id, uuidv7()),
    onSuccess: (copy) => {
      queryClient.invalidateQueries({ queryKey: ['lists'] })
      queryClient.invalidateQueries({ queryKey: ['list', list.id] })
      navigate(listHref(copy.id))
    },
  })
  return (
    <Tooltip label="Copy this list into your own lists, to change it as you like">
      <Button
        size="xs"
        variant="light"
        leftSection={<ForkIcon size={14} />}
        onClick={() => fork.mutate()}
        loading={fork.isPending}
      >
        Fork
      </Button>
    </Tooltip>
  )
}

function ListDetail({
  listId,
  onBack,
  onDeleted,
}: {
  listId: string
  onBack: () => void
  onDeleted: () => void
}) {
  const loggedIn = Boolean(useCurrentUser().data)
  const queryClient = useQueryClient()
  const listQuery = useQuery({ queryKey: ['list', listId], queryFn: () => fetchList(listId) })
  const [editing, setEditing] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const update = useMutation({
    mutationFn: (fields: ListFields) => updateList(listId, fields),
    onSuccess: (updated) => {
      setEditing(false)
      setError(null)
      queryClient.setQueryData(['list', listId], updated)
      queryClient.invalidateQueries({ queryKey: ['lists'] })
    },
    onError: async (err) => setError(await errorMessage(err)),
  })
  const remove = useMutation({
    mutationFn: () => deleteList(listId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['lists'] })
      onDeleted()
    },
  })

  const list = listQuery.data
  return (
    <Stack gap="md">
      <Group justify="space-between" wrap="nowrap">
        <Group gap="xs" wrap="nowrap">
          <ActionIcon variant="subtle" aria-label="Back" onClick={onBack}>
            <BackIcon size={16} />
          </ActionIcon>
          {list ? (
            <>
              <ListIcon name={list.icon} size={22} />
              <Title order={4}>{list.name}</Title>
              <VisibilityBadge list={list} />
              {list.completed ? (
                <Badge color={achievedColor} leftSection={<CompletedIcon size={12} />}>
                  Done
                </Badge>
              ) : null}
            </>
          ) : null}
        </Group>
        {list && !list.owned && list.owner ? (
          <Badge
            variant="light"
            color={sharedColor}
            leftSection={<PublicIcon size={10} />}
            style={{ textTransform: 'none' }}
          >
            {list.builtIn ? 'Built-in' : `Shared by ${list.owner}`}
          </Badge>
        ) : null}
        {list && !list.owned && loggedIn ? (
          <Group gap={4} wrap="nowrap">
            {list.builtIn ? null : <FollowButton list={list} />}
            <ForkButton list={list} />
          </Group>
        ) : null}
        {list && !loggedIn ? <LoginButton label="Log in to follow or fork" /> : null}
        {list?.owned ? (
          <Group gap={4} wrap="nowrap">
            {/* The title already carries the visibility badge; this is the way to send the link. */}
            {list.visibility === 'private' ? null : (
              <ShareButton
                size={28}
                content={() => ({
                  title: list.name,
                  text: `My juggling list "${list.name}" on Go Juggle`,
                  url: window.location.origin + listHref(list.id),
                })}
              />
            )}
            <Button
              size="xs"
              variant="subtle"
              leftSection={<EditIcon size={14} />}
              onClick={() => setEditing(true)}
            >
              Edit
            </Button>
            {confirmingDelete ? (
              <>
                <Button
                  size="xs"
                  color={dangerColor}
                  onClick={() => remove.mutate()}
                  loading={remove.isPending}
                >
                  Delete list
                </Button>
                <Button size="xs" variant="subtle" onClick={() => setConfirmingDelete(false)}>
                  Cancel
                </Button>
              </>
            ) : (
              <Tooltip label="Delete list">
                <ActionIcon
                  color={dangerColor}
                  variant="subtle"
                  aria-label="Delete list"
                  onClick={() => setConfirmingDelete(true)}
                >
                  <DeleteIcon size={16} />
                </ActionIcon>
              </Tooltip>
            )}
          </Group>
        ) : null}
      </Group>

      {listQuery.error ? (
        loggedIn ? (
          <Alert color={dangerColor} title="Unable to load list">
            {(listQuery.error as Error).message}
          </Alert>
        ) : (
          <Alert color={neutralColor} title="This list isn't public">
            <Stack gap="xs" align="flex-start">
              <Text size="sm">If it's yours, log in to see it.</Text>
              <LoginButton />
            </Stack>
          </Alert>
        )
      ) : null}
      {list?.description ? (
        <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
          {list.description}
        </Text>
      ) : null}
      {list && list.goals.length > 0 ? (
        <CompletionProgress
          total={list.totalCompletion}
          relative={list.relativeCompletion}
          size="lg"
        />
      ) : null}
      {list ? (
        <Group gap="xs">
          <Text size="xs" c="dimmed">
            {listStats(list)}
          </Text>
          {list.forkedFrom ? (
            <Text size="xs" c="dimmed">
              Forked from{' '}
              <Anchor component={Link} to={listHref(list.forkedFrom.id)} size="xs">
                {list.forkedFrom.name}
              </Anchor>
            </Text>
          ) : null}
        </Group>
      ) : null}
      {list ? (
        <Modal opened={editing} onClose={() => setEditing(false)} title="Edit list">
          <ListForm
            key={list.updatedAt}
            initial={list}
            submitLabel="Save"
            pending={update.isPending}
            error={error}
            onSubmit={(f) => update.mutate(f)}
          />
        </Modal>
      ) : null}
      {list ? <ListEntries list={list} /> : null}
    </Stack>
  )
}

function ListsOrDetail() {
  const { listId } = useParams()
  const { back, leave } = useBackNavigation('/apps/lists')
  const legacy = legacyResourceHref(useLocation().search)
  if (legacy) return <Navigate to={legacy} replace />
  if (listId) {
    return <ListDetail key={listId} listId={listId} onBack={back} onDeleted={leave} />
  }
  return <ListsOverview />
}

/**
 * Trick lists (#9): the user's library (own, followed, and built-in lists),
 * a paginated directory of other users' public lists to follow or fork,
 * and a per-list page (/apps/lists/<id>) to add, remove, and drag tricks into
 * order. Only the owner can change a list. Other apps can also show
 * results here as an unsaved, temporary list (?view=temporary).
 */
export function TrickListsPanel() {
  // A temporary list (#92) needs no account: it's never stored.
  const location = useLocation()
  const temporary = temporaryListFromState(location.state)
  if (new URLSearchParams(location.search).get('view') === 'temporary' && temporary) {
    return <TemporaryListView list={temporary} />
  }
  // Lists can be browsed without an account; only changing them needs one.
  return <ListsOrDetail />
}
