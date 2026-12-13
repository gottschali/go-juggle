import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Button,
  Card,
  Group,
  Loader,
  Menu,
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
  CompletedIcon,
  DeleteIcon,
  DragHandleIcon,
  CopyIcon,
  GoalIcon,
  MoreIcon,
  PublicIcon,
  RemoveIcon,
  SaveToListIcon,
  SearchIcon,
  SortDescendingIcon,
} from '../icons'
import { useDebouncedValue, useDisclosure } from '@mantine/hooks'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { HTTPError } from 'ky'
import { useState, type MouseEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useBackNavigation } from '../hooks/useBackNavigation'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { errorMessage, startGuest } from '../api/auth'
import { ErrorAlert, ErrorText } from './ErrorAlert'
import {
  addToList,
  followList,
  forkList,
  listQueries,
  moveInList,
  removeFromList,
  removeGoalFromList,
  unfollowList,
  type DiscoverSort,
} from '../api/lists'
import { createTrick, trickFieldsFromName, trickLabel, trickQueries } from '../api/tricks'
import type { Goal, GoalStat, ListEntry, Metric, TrickList } from '../api/types'
import { createGoal } from '../api/goals'
import { goalCurrent, goalSummary, isStatGoal } from '../lib/goals'
import { invalidateGoals, invalidateSession } from '../lib/invalidate'
import { listOrderOptions, sortLists, type ListOrder } from '../lib/listSort'
import { useUrlState } from '../lib/urlState'
import { CompletionProgress } from './CompletionProgress'
import { GoalAchieveButton } from './GoalAchieveButton'
import { MetricValueInput } from './MetricValueInput'
import { DeleteConfirmModal } from './DeleteConfirmModal'
import { ListShareButton } from './ListShareButton'
import { HelpLink } from './HelpLink'
import { ListIcon } from './ListIcon'
import { uuidv7 } from '../lib/uuid'
import { CreatableSelect } from './CreatableSelect'
import { ListForm, NewListModal } from './ListForm'
import { EntityPage } from './entity/EntityPage'
import { listModel } from './entity/models'
import { PrivateBadge } from './PrivateBadge'
import { LoginButton } from './LoginButton'
import { StartGuestButton } from './StartGuestButton'
import { TrickBatchActions } from './TrickBatchActions'
import { TemporaryListView } from './TemporaryListView'
import { accountName, isGoJuggle } from '../lib/accounts'
import { AccountAvatar } from './UserAvatar'
import { temporaryListFromState } from '../lib/temporaryList'
import { legacyResourceHref, listHref, publicProfileHref, trickHref } from '../lib/routes'
import {
  achievedColor,
  dangerColor,
  dangerMenuItemProps,
  neutralColor,
  partialColor,
  sharedColor,
  warningColor,
} from '../colors'

function VisibilityBadge({ list }: { list: TrickList }) {
  if (list.builtIn) return <Badge>Built-in</Badge>
  if (list.visibility === 'private') return <PrivateBadge />
  return (
    <Tooltip
      label={
        list.visibility === 'public'
          ? 'Public: listed for everyone to find, save and copy'
          : 'Shared by link: anyone with the link can see it, but it is listed nowhere'
      }
    >
      <Badge color={sharedColor} leftSection={<PublicIcon size={10} />}>
        {list.visibility === 'public' ? 'Public' : 'By link'}
      </Badge>
    </Tooltip>
  )
}

/** "1/3 goals achieved", or "" for a list without goals. */
function goalStats(list: TrickList): string {
  if (list.goals.length === 0) return ''
  const achieved = list.goals.filter((g) => g.achieved).length
  return `${achieved}/${list.goals.length} ${list.goals.length === 1 ? 'goal' : 'goals'} achieved`
}

/**
 * "12 tricks · 1/3 goals achieved · saved 3 times · 1 copy", leaving out zero
 * counts other than tricks, and the tricks too when `withTricks` is false (the
 * list's own page, whose batch actions say how many there are).
 */
function listStats(list: TrickList, withTricks = true): string {
  const parts = withTricks ? [`${list.itemCount} ${list.itemCount === 1 ? 'trick' : 'tricks'}`] : []
  const goals = goalStats(list)
  if (goals) parts.push(goals)
  if (list.followerCount > 0)
    parts.push(list.followerCount === 1 ? 'saved once' : `saved ${list.followerCount} times`)
  if (list.forkCount > 0)
    parts.push(`${list.forkCount} ${list.forkCount === 1 ? 'copy' : 'copies'}`)
  return parts.join(' · ')
}

/**
 * Signed out, a guest account first (as "New list" starts one), so saving
 * or copying a list needs no sign up: the guest's lists stay in this browser until
 * they add an email.
 */
function useEnsureSession() {
  const queryClient = useQueryClient()
  const loggedIn = Boolean(useCurrentUser().data)
  return async () => {
    if (loggedIn) return
    await startGuest()
    invalidateSession(queryClient)
  }
}

/**
 * Save / Saved toggle for someone else's public list: it then sits under
 * Saved in the user's lists, as its owner keeps changing it.
 */
function FollowButton({ list, size = 'xs' }: { list: TrickList; size?: 'xs' | 'compact-xs' }) {
  const queryClient = useQueryClient()
  const ensureSession = useEnsureSession()
  const toggle = useMutation({
    mutationFn: async () => {
      await ensureSession()
      if (list.following) await unfollowList(list.id)
      else await followList(list.id)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: listQueries.all() })
    },
  })
  return (
    <Button
      size={size}
      variant={list.following ? 'light' : 'filled'}
      leftSection={<SaveToListIcon size={12} />}
      loading={toggle.isPending}
      onClick={(e: MouseEvent) => {
        // Cards are links: saving from one must not open it.
        e.preventDefault()
        e.stopPropagation()
        toggle.mutate()
      }}
    >
      {list.following ? 'Saved' : 'Save'}
    </Button>
  )
}

export function ListCard({ list }: { list: TrickList }) {
  const canFollow = !list.owned && !list.builtIn
  return (
    <Card padding="sm" component={Link} to={listHref(list.id)} style={{ textDecoration: 'none' }}>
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
 * The public lists, the built-in ones among them, a page at a time: the
 * most popular (built-in first, then saves plus copies) or the newest
 * first, filtered by name. The user's own lists are above, not here.
 */
function PublicLists() {
  // In the address, so back from a list returns to the same page of results.
  const [search, setSearch] = useUrlState('search')
  const [debouncedSearch] = useDebouncedValue(search.trim(), 300)
  const [sort, setSort] = useUrlState('discoverSort')
  const [page, setPage] = useUrlState('page')
  const query = useQuery({
    ...listQueries.discover({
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
    <Stack gap="xs" data-tour="builtin-lists">
      <Group justify="space-between" align="flex-end">
        <Text size="sm" fw={500}>
          Public lists
        </Text>
        <Group gap="xs" wrap="nowrap">
          <TextInput
            size="xs"
            placeholder="Search by name"
            aria-label="Search public lists"
            leftSection={<SearchIcon size={14} />}
            value={search}
            onChange={(e) => {
              void setSearch(e.currentTarget.value)
              void setPage(null)
            }}
          />
          <SegmentedControl
            size="xs"
            value={sort}
            onChange={(v) => {
              void setSort(v as DiscoverSort)
              void setPage(null)
            }}
            data={[
              { value: 'popular', label: 'Popular' },
              { value: 'recent', label: 'Newest' },
            ]}
          />
        </Group>
      </Group>
      {query.isLoading ? <Loader /> : null}
      <ErrorAlert error={query.error} title="Unable to load public lists" />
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
          opacity={query.isPlaceholderData ? 0.6 : 1}
        >
          {query.data.lists.map((l) => (
            <ListCard key={l.id} list={l} />
          ))}
        </SimpleGrid>
      ) : null}
      {pages > 1 ? (
        <Group justify="center">
          <Pagination size="sm" total={pages} value={page} onChange={(p) => void setPage(p)} />
        </Group>
      ) : null}
    </Stack>
  )
}

function ListsOverview() {
  const [creating, setCreating] = useState(false)
  const [order, setOrder] = useUrlState('listOrder')
  const loggedIn = Boolean(useCurrentUser().data)
  // Without an account this is just the built-in lists.
  const listsQuery = useQuery(listQueries.list())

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
          <StartGuestButton
            label="New list"
            leftSection={<AddIcon size={14} />}
            onStarted={() => setCreating(true)}
          />
        )}
      </Group>
      <NewListModal opened={creating} onClose={() => setCreating(false)} />

      {listsQuery.isLoading ? <Loader /> : null}
      <ErrorAlert error={listsQuery.error} title="Unable to load lists" />
      {listsQuery.data ? (
        <>
          {loggedIn ? (
            <ListGroup
              title="Your lists"
              lists={lists.filter((l) => l.owned)}
              empty="No lists yet. Create one to collect tricks, order them, and set goals on them."
              order={order}
              onOrderChange={(o) => void setOrder(o)}
            />
          ) : null}
          <ListGroup title="Saved" lists={lists.filter((l) => l.following)} />
        </>
      ) : null}
      <PublicLists />
    </Stack>
  )
}

/** One goal of a list item: what it asks for, where it stands, and the way off the list. */
function EntryGoalRow({ list, goal }: { list: TrickList; goal: Goal }) {
  const queryClient = useQueryClient()
  const [confirming, { open: confirm, close: cancel }] = useDisclosure(false)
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
            <Badge size="xs" color={achievedColor}>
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
                color={neutralColor}
                aria-label={`Take ${goalSummary(goal)} off the list`}
                onClick={confirm}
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
      <DeleteConfirmModal
        opened={confirming}
        onClose={cancel}
        what="this goal from the list"
        verb="Remove"
        reversible
        onConfirm={() => remove.mutateAsync()}
      >
        <Text size="sm">
          {goalSummary(goal)}. It stays on the trick; only this list stops showing it.
        </Text>
      </DeleteConfirmModal>
    </Stack>
  )
}

/** Sets a goal on one item of the list: what to reach on that trick. */
function AddEntryGoal({ list, entry }: { list: TrickList; entry: ListEntry }) {
  const queryClient = useQueryClient()
  const [opened, { set: setOpened, close, toggle }] = useDisclosure(false)
  const [metric, setMetric] = useState<Metric>('catches')
  const [stat, setStat] = useState<GoalStat>('best')
  const [target, setTarget] = useState<number | ''>('')
  const add = useMutation({
    mutationFn: () =>
      createGoal({
        id: uuidv7(),
        trickId: entry.trick.id,
        listId: list.id,
        metric,
        stat,
        target: Number(target),
      }),
    onSuccess: () => {
      setTarget('')
      close()
      invalidateGoals(queryClient)
    },
    meta: { showsError: true },
  })
  return (
    <Popover opened={opened} onChange={setOpened} position="bottom-end" trapFocus>
      <Tooltip label="Set a goal on this trick, on this list">
        <Popover.Target>
          <ActionIcon
            size="sm"
            color={neutralColor}
            aria-label={`Set a goal on ${trickLabel(entry.trick)}`}
            onClick={toggle}
          >
            <GoalIcon size={14} />
          </ActionIcon>
        </Popover.Target>
      </Tooltip>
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
          <ErrorText error={add.error} maw={240} />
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
          <Badge variant="outline" tt="none">
            {entry.trick.siteswap}
          </Badge>
        ) : null}
        {editable ? <AddEntryGoal list={list} entry={entry} /> : null}
        {editable ? (
          <Menu position="bottom-end" withinPortal>
            <Tooltip label="More actions">
              <Menu.Target>
                <ActionIcon size="sm" aria-label={`More actions for ${trickLabel(entry.trick)}`}>
                  <MoreIcon size={14} />
                </ActionIcon>
              </Menu.Target>
            </Tooltip>
            <Menu.Dropdown>
              <Menu.Item
                {...dangerMenuItemProps}
                leftSection={<DeleteIcon size={14} />}
                onClick={onRemove}
              >
                Remove from list
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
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
  const tricksQuery = useQuery(trickQueries.readable())
  const onList = new Set(entries.map((e) => e.trick.id))
  const options = (tricksQuery.data ?? [])
    .filter((t) => !onList.has(t.id))
    .map((t) => ({ value: t.id, label: trickLabel(t) }))

  const invalidate = () => queryClient.invalidateQueries({ queryKey: listQueries.all() })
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
      queryClient.invalidateQueries({ queryKey: trickQueries.all() })
    },
  })

  return (
    <CreatableSelect
      placeholder="Add a trick..."
      aria-label="Add a trick"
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
  const key = listQueries.entries(list.id).queryKey
  const entriesQuery = useQuery(listQueries.entries(list.id))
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
    onError: (err) => {
      // A 409 means someone (another tab) reordered the list meanwhile; the
      // refetch below shows the current order to drag from.
      setMoveError(
        err instanceof HTTPError && err.response.status === 409
          ? 'The list changed elsewhere; it has been reloaded.'
          : errorMessage(err),
      )
      queryClient.invalidateQueries({ queryKey: key })
    },
  })
  const remove = useMutation({
    mutationFn: (trickId: string) => removeFromList(list.id, trickId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: key })
      queryClient.invalidateQueries({ queryKey: listQueries.all() })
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
      {entriesQuery.isLoading ? <Loader /> : null}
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
  const ensureSession = useEnsureSession()
  const fork = useMutation({
    mutationFn: async () => {
      await ensureSession()
      return forkList(list.id, uuidv7())
    },
    onSuccess: (copy) => {
      queryClient.invalidateQueries({ queryKey: listQueries.all() })
      navigate(listHref(copy.id))
    },
  })
  return (
    <Tooltip label="Copy this list into your own lists, to change it as you like">
      <Button
        size="xs"
        variant="light"
        leftSection={<CopyIcon size={14} />}
        onClick={() => fork.mutate()}
        loading={fork.isPending}
      >
        Copy
      </Button>
    </Tooltip>
  )
}

/**
 * Who shared someone else's list, under its title: their profile icon and
 * name, the name linking to their profile when it is public.
 */
function ListOwnerCredit({ list }: { list: TrickList }) {
  const name = accountName(list.owner, list.builtIn)
  return (
    <Group gap={6} wrap="nowrap">
      <AccountAvatar
        username={list.owner}
        builtIn={list.builtIn}
        src={list.ownerPictureUrl}
        size={20}
      />
      <Text size="xs" c="dimmed">
        {/* A built-in list is Go Juggle's own, or from a site it credits. */}
        {!list.builtIn ? 'Shared by ' : isGoJuggle(list.owner, true) ? 'Built into ' : 'From the '}
        {list.ownerProfilePublic ? (
          <Anchor component={Link} to={publicProfileHref(list.owner)} size="xs">
            {name}
          </Anchor>
        ) : (
          name
        )}
      </Text>
    </Group>
  )
}

function ListDetail({ listId, onDeleted }: { listId: string; onDeleted: () => void }) {
  const loggedIn = Boolean(useCurrentUser().data)
  const listQuery = useQuery(listQueries.detail(listId))

  return (
    <EntityPage
      model={listModel}
      query={listQuery}
      onDeleted={onDeleted}
      editInMenu
      title={(list) => list.name}
      icon={(list) => <ListIcon name={list.icon} size={22} />}
      badges={(list) => (
        <>
          {/* An owner's own list gets its visibility on the Share button, and a
              built-in one says so in its credit below the title. */}
          {list.owned || list.builtIn ? null : <VisibilityBadge list={list} />}
          {list.completed ? (
            <Badge color={achievedColor} leftSection={<CompletedIcon size={12} />}>
              Done
            </Badge>
          ) : null}
        </>
      )}
      actions={(list) =>
        list.owned ? (
          list.builtIn ? null : (
            <ListShareButton list={list} />
          )
        ) : (
          <Group gap={4} wrap="nowrap">
            {list.builtIn ? null : <FollowButton list={list} />}
            <ForkButton list={list} />
          </Group>
        )
      }
      canEdit={(list) => list.owned}
      canDelete={(list) => list.owned}
      editForm={(list, form) => (
        <ListForm
          key={list.updatedAt}
          initial={list}
          submitLabel="Save"
          pending={form.pending}
          error={form.error}
          onSubmit={form.submit}
        />
      )}
      renderError={(error) =>
        loggedIn ? (
          <Alert color={dangerColor} title="Unable to load list">
            {errorMessage(error)}
          </Alert>
        ) : (
          <Alert color={neutralColor} title="This list isn't public">
            <Stack gap="xs" align="flex-start">
              <Text size="sm">If it's yours, log in to see it.</Text>
              <LoginButton />
            </Stack>
          </Alert>
        )
      }
    >
      {(list) => (
        <>
          {list.owner && !list.owned ? <ListOwnerCredit list={list} /> : null}
          {list.description ? (
            <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
              {list.description}
            </Text>
          ) : null}
          {list.goals.length > 0 ? (
            <CompletionProgress
              total={list.totalCompletion}
              relative={list.relativeCompletion}
              size="lg"
              // On the labels' line, so the three fit on one row.
              note={
                <Text size="xs" c="dimmed">
                  {listStats(list, false)}
                </Text>
              }
            />
          ) : null}
          <Group gap="xs">
            {list.goals.length === 0 && listStats(list, false) ? (
              <Text size="xs" c="dimmed">
                {listStats(list, false)}
              </Text>
            ) : null}
            {list.forkedFrom ? (
              <Text size="xs" c="dimmed">
                Copied from{' '}
                <Anchor component={Link} to={listHref(list.forkedFrom.id)} size="xs">
                  {list.forkedFrom.name}
                </Anchor>
              </Text>
            ) : null}
          </Group>
          <ListEntries list={list} />
        </>
      )}
    </EntityPage>
  )
}

function ListsOrDetail() {
  const { listId } = useParams()
  const { leave } = useBackNavigation('/apps/lists')
  const legacy = legacyResourceHref(useLocation().search)
  if (legacy) return <Navigate to={legacy} replace />
  if (listId) {
    return <ListDetail key={listId} listId={listId} onDeleted={leave} />
  }
  return <ListsOverview />
}

/**
 * Trick lists (#9): the user's library (own, saved, and built-in lists),
 * a paginated directory of other users' public lists to save or copy,
 * and a per-list page (/apps/lists/<id>) to add, remove, and drag tricks into
 * order. Only the owner can change a list. Other apps can also show
 * results here as an unsaved, temporary list (?view=temporary).
 */
export default function TrickListsPanel() {
  // A temporary list (#92) needs no account: it's never stored.
  const location = useLocation()
  const [view] = useUrlState('listsView')
  const temporary = temporaryListFromState(location.state)
  if (view === 'temporary' && temporary) {
    return <TemporaryListView list={temporary} />
  }
  // Lists can be browsed without an account; only changing them needs one.
  return <ListsOrDetail />
}
