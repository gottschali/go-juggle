import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Button,
  CloseButton,
  Group,
  Loader,
  Menu,
  Popover,
  Progress,
  Select,
  Stack,
  Text,
  Tooltip,
  VisuallyHidden,
} from '@mantine/core'
import { arrayMove } from '@dnd-kit/sortable'
import { useDisclosure } from '@mantine/hooks'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { HTTPError } from 'ky'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { errorMessage } from '../api/auth'
import { createGoal } from '../api/goals'
import {
  addToList,
  listQueries,
  moveInList,
  removeFromList,
  removeGoalFromList,
  setListOrder,
} from '../api/lists'
import {
  ALL_TRICKS_LIMIT,
  createTrick,
  trickFieldsFromName,
  trickLabel,
  trickQueries,
} from '../api/tricks'
import type { Goal, GoalStat, ListEntry, Metric, TrickList } from '../api/types'
import {
  achievedColor,
  dangerMenuItemProps,
  neutralColor,
  partialColor,
  warningColor,
} from '../colors'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { useIsMobile } from '../hooks/useIsMobile'
import { DeleteIcon, GoalIcon, MoreIcon, RemoveIcon } from '../icons'
import { goalCurrent, goalSummary, isStatGoal } from '../lib/goals'
import { goalProgress, isListOrder, LIST_ORDER, sortListEntries } from '../lib/listEntrySort'
import { timeAgo } from '../lib/relativeTime'
import { invalidateGoals } from '../lib/invalidate'
import { trickHref } from '../lib/routes'
import type { SortStatus } from '../lib/urlState'
import { uuidv7 } from '../lib/uuid'
import { CreatableSelect } from './CreatableSelect'
import { DeleteConfirmModal } from './DeleteConfirmModal'
import { ErrorText } from './ErrorAlert'
import { GoalAchieveButton } from './GoalAchieveButton'
import { MetricValueInput } from './MetricValueInput'
import { PatternPreview } from './PatternPreview'
import { ResponsiveDataTable } from './ResponsiveDataTable'
import { TrickBatchActions } from './TrickBatchActions'
import { TrickCard } from './TrickTable'

/** An icon button's size: finger sized on a phone, compact beside a mouse. */
function useActionSize() {
  return useIsMobile() ? 'lg' : 'sm'
}

/** One goal of a list item: what it asks for, where it stands, and the way off the list. */
function EntryGoalRow({ list, goal }: { list: TrickList; goal: Goal }) {
  const queryClient = useQueryClient()
  const size = useActionSize()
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
                size={size}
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
        aria-label={`Progress on ${goalSummary(goal)}`}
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
  const size = useActionSize()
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
            size={size}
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

/** What the owner can do with one item: set a goal on it, and the rest behind the dots. */
function EntryActions({
  list,
  entry,
  onRemove,
}: {
  list: TrickList
  entry: ListEntry
  onRemove: () => void
}) {
  const size = useActionSize()
  return (
    <Group gap={4} wrap="nowrap" justify="flex-end">
      <AddEntryGoal list={list} entry={entry} />
      <Menu position="bottom-end" withinPortal>
        <Tooltip label="More actions">
          <Menu.Target>
            <ActionIcon size={size} aria-label={`More actions for ${trickLabel(entry.trick)}`}>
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
    </Group>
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

/** The list's order changed elsewhere: what a 409 from a reorder means. */
const staleListMessage = (err: Error, what: string) =>
  err instanceof HTTPError && err.response.status === 409
    ? new Error(`The list changed elsewhere; it has been reloaded. ${what}`)
    : err

/**
 * Above a list sorted other than by its own order: the way back to it, and
 * for the owner "Save as list order"; after a save, a one-time Undo (kept
 * nowhere but here) that puts the order before it back.
 */
function SortBar({
  list,
  sorted,
  entries,
  inListOrder,
  onReset,
}: {
  list: TrickList
  /** The list as shown, sorted. */
  sorted: ListEntry[]
  /** The list in its own order. */
  entries: ListEntry[]
  inListOrder: boolean
  onReset: () => void
}) {
  const queryClient = useQueryClient()
  // The order before a save, and the order saved: the undo holds while the
  // list is still in the saved order (a drag or an added trick ends it).
  const [saved, setSaved] = useState<{ before: string[]; after: string[] } | null>(null)
  const refetch = () =>
    queryClient.invalidateQueries({ queryKey: listQueries.entries(list.id).queryKey })
  const save = useMutation({
    mutationFn: (order: string[]) => setListOrder(list.id, order),
    onSuccess: async () => {
      await refetch()
      onReset()
    },
    onError: refetch,
  })
  const undo = useMutation({
    mutationFn: (order: string[]) => setListOrder(list.id, order),
    onSuccess: async () => {
      setSaved(null)
      await refetch()
    },
    onError: () => {
      setSaved(null)
      return refetch()
    },
  })
  const ids = (es: ListEntry[]) => es.map((e) => e.trick.id)

  if (inListOrder) {
    const order = ids(entries)
    const stillApplies =
      saved !== null &&
      saved.after.length === order.length &&
      saved.after.every((id, i) => id === order[i])
    if (!stillApplies && !undo.error) return null
    return (
      <Group gap="xs" justify="space-between" wrap="wrap">
        {stillApplies ? (
          <>
            <Text size="sm" c="dimmed">
              Saved as the list's order.
            </Text>
            <Group gap="xs">
              <Button
                size="xs"
                variant="subtle"
                onClick={() => saved && undo.mutate(saved.before)}
                loading={undo.isPending}
              >
                Undo
              </Button>
              <CloseButton
                size="sm"
                aria-label="Keep the new order"
                onClick={() => setSaved(null)}
              />
            </Group>
          </>
        ) : null}
        {undo.error ? (
          <ErrorText w="100%" error={staleListMessage(undo.error, 'Nothing was undone.')} />
        ) : null}
      </Group>
    )
  }
  return (
    <Group gap="xs" justify="space-between" wrap="wrap">
      <Text size="sm" c="dimmed">
        {list.owned
          ? 'Sorted for viewing. Drag to reorder works in list order.'
          : 'Sorted for viewing.'}
      </Text>
      <Group gap="xs">
        <Button size="xs" variant="subtle" onClick={onReset}>
          List order
        </Button>
        {list.owned ? (
          <Tooltip label="Make this sort the list's own order (you can undo it once)">
            <Button
              size="xs"
              variant="light"
              onClick={() => {
                undo.reset()
                setSaved({ before: ids(entries), after: ids(sorted) })
                save.mutate(ids(sorted), { onError: () => setSaved(null) })
              }}
              loading={save.isPending}
            >
              Save as list order
            </Button>
          </Tooltip>
        ) : null}
      </Group>
      {save.error ? (
        <ErrorText w="100%" error={staleListMessage(save.error, 'Save again to keep this sort.')} />
      ) : null}
    </Group>
  )
}

/**
 * The tricks on a list's own page: as cards with a pattern preview or as
 * a table (the user's Cards / Table choice), each with the goals the list
 * sets on it, in the list's order or sorted by a column (`sort`, the
 * page's URL state). The owner adds tricks, drags them into order (in
 * either layout, in the list's order only), keeps a sort as the list's
 * order, sets goals and removes tricks; anyone signed in can act on all
 * of them at once.
 */
export function ListEntries({
  list,
  sort = LIST_ORDER,
  onSortChange,
}: {
  list: TrickList
  /** How the tricks are shown; the list's own order by default. */
  sort?: SortStatus
  onSortChange?: (sort: SortStatus) => void
}) {
  const loggedIn = Boolean(useCurrentUser().data)
  const queryClient = useQueryClient()
  const key = listQueries.entries(list.id).queryKey
  const entriesQuery = useQuery(listQueries.entries(list.id))
  const [moveError, setMoveError] = useState<string | null>(null)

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
  const inListOrder = isListOrder(sort)
  // When the viewer last practiced each trick, for that sort and column;
  // shares the library's cache.
  const recencyQuery = useQuery({
    ...trickQueries.leastRecent(ALL_TRICKS_LIMIT),
    enabled: loggedIn,
  })
  const lastPracticed = new Map(
    (recencyQuery.data ?? []).map((r) => [r.trick.id, r.lastPracticedAt]),
  )
  const shown = sortListEntries(entries, sort, lastPracticed)
  const placeOf = new Map(ids.map((id, i) => [id, i]))

  const handleMove = (from: number, to: number) => {
    const reordered = arrayMove(entries, from, to)
    // Optimistic: show the new order now, then send the neighbours'
    // (unchanged) positions so the server can key the moved item between them.
    queryClient.setQueryData<ListEntry[]>(key, reordered)
    move.mutate({
      trickId: entries[from].trick.id,
      after: reordered[to - 1]?.position,
      before: reordered[to + 1]?.position,
    })
  }
  const actions = (entry: ListEntry) =>
    list.owned ? (
      <EntryActions list={list} entry={entry} onRemove={() => remove.mutate(entry.trick.id)} />
    ) : null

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
      {entries.length > 1 ? (
        <SortBar
          list={list}
          sorted={shown}
          entries={entries}
          inListOrder={inListOrder}
          onReset={() => onSortChange?.(LIST_ORDER)}
        />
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
      {entries.length > 0 ? (
        // No pagination: the list is in the owner's order, and a drag cannot cross a page.
        <ResponsiveDataTable<ListEntry>
          records={shown}
          idAccessor={(e) => e.trick.id}
          // A drag reorders the list itself, so it only makes sense in the list's order.
          sortable={
            list.owned && inListOrder
              ? { onMove: handleMove, handleLabel: (e) => `Drag ${trickLabel(e.trick)} to reorder` }
              : undefined
          }
          {...(onSortChange ? { sortStatus: sort, onSortStatusChange: onSortChange } : {})}
          renderCard={(entry) => (
            <TrickCard row={entry} linked withoutLastPracticed actions={actions(entry)} />
          )}
          renderCardAside={({ trick }) =>
            trick.siteswap ? <PatternPreview pattern={trick.siteswap} /> : null
          }
          rowExpansion={{
            trigger: 'always',
            expandable: ({ record }) => record.goals.length > 0,
            content: ({ record }) => (
              <Stack gap={4} px="sm" py={6}>
                {record.goals.map((g) => (
                  <EntryGoalRow key={g.id} list={list} goal={g} />
                ))}
              </Stack>
            ),
          }}
          withTableBorder
          verticalSpacing="xs"
          columns={[
            {
              accessor: 'position',
              sortable: true,
              title: (
                <Tooltip label="List order">
                  <span>#</span>
                </Tooltip>
              ),
              width: 40,
              textAlign: 'right',
              // The trick's place in the list, whichever way it is sorted.
              render: ({ trick }) => (
                <Text size="xs" c="dimmed">
                  {(placeOf.get(trick.id) ?? 0) + 1}
                </Text>
              ),
            },
            {
              accessor: 'name',
              sortable: true,
              title: 'Name',
              render: ({ trick }) => (
                <Anchor component={Link} to={trickHref(trick.id)} size="sm" fw={500}>
                  {trickLabel(trick)}
                </Anchor>
              ),
            },
            {
              accessor: 'siteswap',
              sortable: true,
              title: 'Siteswap',
              render: ({ trick }) =>
                trick.siteswap ? (
                  <Badge variant="outline" size="sm" tt="none">
                    {trick.siteswap}
                  </Badge>
                ) : null,
            },
            {
              accessor: 'props',
              sortable: true,
              title: 'Props',
              textAlign: 'right',
              render: ({ trick }) => trick.props ?? '',
            },
            {
              accessor: 'difficulty',
              sortable: true,
              title: 'Difficulty',
              textAlign: 'right',
              render: ({ trick }) => trick.difficulty ?? '',
            },
            {
              accessor: 'progress',
              sortable: true,
              title: 'Goals',
              textAlign: 'right',
              render: (entry) => {
                const progress = goalProgress(entry)
                return progress === undefined ? '' : `${Math.round(progress * 100)}%`
              },
            },
            {
              accessor: 'lastPracticedAt',
              sortable: true,
              title: 'Last practiced',
              hidden: !loggedIn,
              render: ({ trick }) => {
                const at = lastPracticed.get(trick.id)
                return (
                  <Text size="sm" c="dimmed">
                    {at ? timeAgo(at) : 'never'}
                  </Text>
                )
              },
            },
            {
              accessor: 'createdAt',
              sortable: true,
              title: 'Added',
              render: ({ createdAt }) => (
                <Text size="sm" c="dimmed">
                  {timeAgo(createdAt)}
                </Text>
              ),
            },
            {
              accessor: 'actions',
              title: <VisuallyHidden>Actions</VisuallyHidden>,
              textAlign: 'right',
              hidden: !list.owned,
              render: (entry) => actions(entry),
            },
          ]}
        />
      ) : null}
    </Stack>
  )
}
