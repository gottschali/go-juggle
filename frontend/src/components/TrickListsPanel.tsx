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
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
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
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/icons/ArrowLeft'
import { DotsSixVerticalIcon } from '@phosphor-icons/react/dist/icons/DotsSixVertical'
import { GitForkIcon } from '@phosphor-icons/react/dist/icons/GitFork'
import { GlobeIcon } from '@phosphor-icons/react/dist/icons/Globe'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/icons/MagnifyingGlass'
import { LockIcon } from '@phosphor-icons/react/dist/icons/Lock'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/icons/PencilSimple'
import { PlusIcon } from '@phosphor-icons/react/dist/icons/Plus'
import { TrashIcon } from '@phosphor-icons/react/dist/icons/Trash'
import { UsersIcon } from '@phosphor-icons/react/dist/icons/Users'
import { useDebouncedValue } from '@mantine/hooks'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { HTTPError } from 'ky'
import { useState, type MouseEvent } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { errorMessage } from '../api/auth'
import {
  addToList,
  createList,
  deleteList,
  discoverLists,
  fetchList,
  fetchListEntries,
  fetchLists,
  followList,
  forkList,
  moveInList,
  removeFromList,
  unfollowList,
  updateList,
  type DiscoverSort,
  type ListFields,
} from '../api/lists'
import { createTrick, fetchReadableTricks, trickLabel } from '../api/tricks'
import type { ListEntry, TrickList } from '../api/types'
import { listIcons } from '../lib/listIcons'
import { ListIcon } from './ListIcon'
import { uuidv7 } from '../lib/uuid'
import { CreatableSelect } from './CreatableSelect'
import { RequireSession } from './RequireSession'
import { TemporaryListView } from './TemporaryListView'
import { temporaryListFromState } from '../lib/temporaryList'

const iconOptions = Object.keys(listIcons).map((name) => ({ value: name, label: name.replace(/([a-z])([A-Z])/g, '$1 $2') }))

function VisibilityBadge({ list }: { list: TrickList }) {
  if (list.builtIn) return <Badge variant="light">Built-in</Badge>
  return list.visibility === 'public' ? (
    <Badge variant="light" color="teal" leftSection={<GlobeIcon size={10} />}>
      Public
    </Badge>
  ) : (
    <Badge variant="light" color="gray" leftSection={<LockIcon size={10} />}>
      Private
    </Badge>
  )
}

/** Name, description, icon, and visibility: used to create a list and to edit one. */
function ListForm({
  initial,
  submitLabel,
  pending,
  error,
  onSubmit,
}: {
  initial?: TrickList
  submitLabel: string
  pending: boolean
  error: string | null
  onSubmit: (fields: ListFields) => void
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [icon, setIcon] = useState<string | null>(initial?.icon ?? 'ListBullets')
  const [visibility, setVisibility] = useState<ListFields['visibility']>(initial?.visibility ?? 'private')

  return (
    <Stack gap="xs">
      <TextInput label="Name" value={name} onChange={(e) => setName(e.currentTarget.value)} data-autofocus required />
      <Textarea
        label="Description"
        autosize
        minRows={2}
        value={description}
        onChange={(e) => setDescription(e.currentTarget.value)}
      />
      <Select
        label="Icon"
        data={iconOptions}
        value={icon}
        onChange={setIcon}
        leftSection={<ListIcon name={icon} size={16} />}
        renderOption={({ option, checked }) => (
          <Group gap="xs" wrap="nowrap">
            <ListIcon name={option.value} size={16} />
            <Text size="sm" fw={checked ? 600 : undefined}>
              {option.label}
            </Text>
          </Group>
        )}
        allowDeselect={false}
      />
      <Stack gap={2}>
        <Text size="sm" fw={500}>
          Visibility
        </Text>
        <SegmentedControl
          value={visibility}
          onChange={(v) => setVisibility(v as ListFields['visibility'])}
          data={[
            { value: 'private', label: 'Private' },
            { value: 'public', label: 'Public' },
          ]}
        />
        <Text size="xs" c="dimmed">
          {visibility === 'public'
            ? 'Anyone signed in can see this list and the tricks on it.'
            : 'Only you can see this list.'}
        </Text>
      </Stack>
      {error ? (
        <Alert color="red" title="Could not save list">
          {error}
        </Alert>
      ) : null}
      <Group justify="flex-end">
        <Button
          onClick={() => onSubmit({ name: name.trim(), description: description.trim(), icon: icon ?? '', visibility })}
          loading={pending}
          disabled={!name.trim()}
        >
          {submitLabel}
        </Button>
      </Group>
    </Stack>
  )
}

/** "12 tricks · 3 followers · 1 fork", leaving out zero counts other than tricks. */
function listStats(list: TrickList): string {
  const parts = [`${list.itemCount} ${list.itemCount === 1 ? 'trick' : 'tricks'}`]
  if (list.followerCount > 0) parts.push(`${list.followerCount} ${list.followerCount === 1 ? 'follower' : 'followers'}`)
  if (list.forkCount > 0) parts.push(`${list.forkCount} ${list.forkCount === 1 ? 'fork' : 'forks'}`)
  return parts.join(' · ')
}

/** Follow / Following toggle for someone else's public list. */
function FollowButton({ list, size = 'xs' }: { list: TrickList; size?: 'xs' | 'compact-xs' }) {
  const queryClient = useQueryClient()
  const toggle = useMutation({
    mutationFn: () => (list.following ? unfollowList(list.id) : followList(list.id).then(() => undefined)),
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
      leftSection={<UsersIcon size={12} />}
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
  const canFollow = !list.owned && !list.builtIn
  return (
    <Card withBorder padding="sm" component={Link} to={`/apps/lists?list=${list.id}`} style={{ textDecoration: 'none' }}>
      <Stack gap={4}>
        <Group gap="xs" wrap="nowrap" justify="space-between">
          <Group gap="xs" wrap="nowrap" miw={0}>
            <ListIcon name={list.icon} />
            <Text fw={500} truncate>
              {list.name}
            </Text>
          </Group>
          <VisibilityBadge list={list} />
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
      </Stack>
    </Card>
  )
}

export function ListGroup({ title, lists, empty }: { title: string; lists: TrickList[]; empty?: string }) {
  if (lists.length === 0 && !empty) return null
  return (
    <Stack gap="xs">
      <Text size="sm" fw={500}>
        {title}
      </Text>
      {lists.length === 0 ? (
        <Text size="sm" c="dimmed">
          {empty}
        </Text>
      ) : (
        <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }} spacing="xs">
          {lists.map((l) => (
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
      discoverLists({ q: debouncedSearch, sort, limit: DISCOVER_PAGE_SIZE, offset: (page - 1) * DISCOVER_PAGE_SIZE }),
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
            leftSection={<MagnifyingGlassIcon size={14} />}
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
        <Alert color="red" title="Unable to load public lists">
          {(query.error as Error).message}
        </Alert>
      ) : null}
      {query.data && query.data.lists.length === 0 ? (
        <Text size="sm" c="dimmed">
          {debouncedSearch ? `No public lists match "${debouncedSearch}".` : 'No one has shared a public list yet.'}
        </Text>
      ) : null}
      {query.data && query.data.lists.length > 0 ? (
        <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }} spacing="xs" style={{ opacity: query.isPlaceholderData ? 0.6 : 1 }}>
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
  const queryClient = useQueryClient()
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const listsQuery = useQuery({ queryKey: ['lists'], queryFn: fetchLists })

  const create = useMutation({
    mutationFn: (fields: ListFields) => createList(uuidv7(), fields),
    onSuccess: () => {
      setCreating(false)
      setError(null)
      queryClient.invalidateQueries({ queryKey: ['lists'] })
    },
    onError: async (err) => setError(await errorMessage(err)),
  })

  const lists = listsQuery.data ?? []
  return (
    <Stack gap="md">
      <Group justify="space-between">
        <Title order={4}>Trick lists</Title>
        <Button size="xs" leftSection={<PlusIcon size={14} />} onClick={() => setCreating(true)}>
          New list
        </Button>
      </Group>
      <Modal opened={creating} onClose={() => setCreating(false)} title="New list">
        <ListForm submitLabel="Create list" pending={create.isPending} error={error} onSubmit={(f) => create.mutate(f)} />
      </Modal>

      {listsQuery.isLoading ? <Loader size="sm" /> : null}
      {listsQuery.error ? (
        <Alert color="red" title="Unable to load lists">
          {(listsQuery.error as Error).message}
        </Alert>
      ) : null}
      {listsQuery.data ? (
        <>
          <ListGroup title="Your lists" lists={lists.filter((l) => l.owned)} empty="No lists yet. Create one to collect and order tricks." />
          <ListGroup title="Following" lists={lists.filter((l) => l.following)} />
          <ListGroup title="Built-in" lists={lists.filter((l) => l.builtIn)} />
        </>
      ) : null}
      <DiscoverLists />
    </Stack>
  )
}

function EntryRow({
  entry,
  index,
  editable,
  onRemove,
}: {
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
    <Group
      ref={setNodeRef}
      gap="xs"
      wrap="nowrap"
      py={4}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.6 : 1,
        borderBottom: '1px solid var(--mantine-color-default-border)',
        background: 'var(--mantine-color-body)',
      }}
    >
      {editable ? (
        <ActionIcon variant="subtle" color="gray" aria-label="Drag to reorder" style={{ cursor: 'grab' }} {...attributes} {...listeners}>
          <DotsSixVerticalIcon size={16} />
        </ActionIcon>
      ) : null}
      <Text size="xs" c="dimmed" w={24} ta="right">
        {index + 1}
      </Text>
      <Anchor component={Link} to={`/apps/tricks?trick=${entry.trick.id}`} size="sm" flex={1} truncate>
        {trickLabel(entry.trick)}
      </Anchor>
      {entry.trick.name && entry.trick.siteswap ? (
        <Badge variant="outline" style={{ textTransform: 'none' }}>
          {entry.trick.siteswap}
        </Badge>
      ) : null}
      {editable ? (
        <Tooltip label="Remove from list">
          <ActionIcon size="sm" color="red" variant="subtle" aria-label={`Remove ${trickLabel(entry.trick)}`} onClick={onRemove}>
            <TrashIcon size={14} />
          </ActionIcon>
        </Tooltip>
      ) : null}
    </Group>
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
  const add = useMutation({ mutationFn: (trickId: string) => addToList(listId, trickId), onSuccess: invalidate })
  const createAndAdd = useMutation({
    mutationFn: async (name: string) => {
      const trick = await createTrick(uuidv7(), { name })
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
      {moveError ? (
        <Alert color="yellow" withCloseButton onClose={() => setMoveError(null)}>
          {moveError}
        </Alert>
      ) : null}
      {entriesQuery.isLoading ? <Loader size="sm" /> : null}
      {entriesQuery.data && entries.length === 0 ? (
        <Text size="sm" c="dimmed">
          {list.owned ? 'No tricks yet. Add one above, or use "Save to list" on a trick page.' : 'This list is empty.'}
        </Text>
      ) : null}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <Stack gap={0}>
            {entries.map((entry, i) => (
              <EntryRow
                key={entry.trick.id}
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
      navigate(`?list=${copy.id}`)
    },
  })
  return (
    <Tooltip label="Copy this list into your own lists, to change it as you like">
      <Button size="xs" variant="light" leftSection={<GitForkIcon size={14} />} onClick={() => fork.mutate()} loading={fork.isPending}>
        Fork
      </Button>
    </Tooltip>
  )
}

function ListDetail({ listId, onBack }: { listId: string; onBack: () => void }) {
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
      onBack()
    },
  })

  const list = listQuery.data
  return (
    <Stack gap="md">
      <Group justify="space-between" wrap="nowrap">
        <Group gap="xs" wrap="nowrap">
          <ActionIcon variant="subtle" aria-label="Back to lists" onClick={onBack}>
            <ArrowLeftIcon size={16} />
          </ActionIcon>
          {list ? (
            <>
              <ListIcon name={list.icon} size={22} />
              <Title order={4}>{list.name}</Title>
              <VisibilityBadge list={list} />
            </>
          ) : null}
        </Group>
        {list && !list.owned ? (
          <Group gap={4} wrap="nowrap">
            {list.builtIn ? null : <FollowButton list={list} />}
            <ForkButton list={list} />
          </Group>
        ) : null}
        {list?.owned ? (
          <Group gap={4} wrap="nowrap">
            <Button size="xs" variant="subtle" leftSection={<PencilSimpleIcon size={14} />} onClick={() => setEditing(true)}>
              Edit
            </Button>
            {confirmingDelete ? (
              <>
                <Button size="xs" color="red" onClick={() => remove.mutate()} loading={remove.isPending}>
                  Delete list
                </Button>
                <Button size="xs" variant="subtle" onClick={() => setConfirmingDelete(false)}>
                  Cancel
                </Button>
              </>
            ) : (
              <Tooltip label="Delete list">
                <ActionIcon color="red" variant="subtle" aria-label="Delete list" onClick={() => setConfirmingDelete(true)}>
                  <TrashIcon size={16} />
                </ActionIcon>
              </Tooltip>
            )}
          </Group>
        ) : null}
      </Group>

      {listQuery.error ? (
        <Alert color="red" title="Unable to load list">
          {(listQuery.error as Error).message}
        </Alert>
      ) : null}
      {list?.description ? (
        <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
          {list.description}
        </Text>
      ) : null}
      {list ? (
        <Group gap="xs">
          <Text size="xs" c="dimmed">
            {listStats(list)}
          </Text>
          {list.forkedFrom ? (
            <Text size="xs" c="dimmed">
              Forked from{' '}
              <Anchor component={Link} to={`?list=${list.forkedFrom.id}`} size="xs">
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
  const [searchParams, setSearchParams] = useSearchParams()
  const listId = searchParams.get('list')
  if (listId) {
    return <ListDetail key={listId} listId={listId} onBack={() => setSearchParams({})} />
  }
  return <ListsOverview />
}

/**
 * Trick lists (#9): the user's library (own, followed, and built-in lists),
 * a paginated directory of other users' public lists to follow or fork,
 * and a per-list page (?list=<id>) to add, remove, and drag tricks into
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
  return (
    <RequireSession>
      <ListsOrDetail />
    </RequireSession>
  )
}
