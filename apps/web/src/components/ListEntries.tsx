import { lowercaseFirst, withEllipsis } from '../lib/translationText'
import { useReadableTrickOptions } from '../hooks/useReadableTrickOptions'
import { TrickSearchModal } from './TrickSearchModal'
import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Box,
  Button,
  CloseButton,
  Group,
  Loader,
  Menu,
  Modal,
  Popover,
  Progress,
  Select,
  Stack,
  Switch,
  Text,
  Textarea,
  Tooltip,
} from '@mantine/core'
import { arrayMove } from '@dnd-kit/sortable'
import { useDisclosure, useLocalStorage } from '@mantine/hooks'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { HTTPError } from 'ky'
import { Fragment, useState } from 'react'
import { Link } from 'react-router-dom'
import { errorMessage } from '../api/auth'
import { createGoal } from '../api/goals'
import {
  addListEdge,
  addListItem,
  listQueries,
  moveInList,
  removeGoalFromList,
  removeListEdge,
  removeListItem,
  setListItemNote,
  setListMode,
  setListOrder,
  tickListItem,
} from '../api/lists'
import { createTrick, trickFieldsFromName, trickLabel, trickQueries } from '../api/tricks'
import type { Goal, GoalStat, ListEntry, ListMode, Metric, TrickList } from '../api/types'
import {
  accentColor,
  achievedColor,
  dangerMenuItemProps,
  neutralColor,
  partialColor,
  warningColor,
} from '../colors'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { useIsMobile } from '../hooks/useIsMobile'
import { useTableLayout } from '../hooks/useTableLayout'
import {
  DeleteIcon,
  EditIcon,
  GoalIcon,
  ListNoteIcon,
  MoreIcon,
  AchievedIcon,
  CompletedIcon,
  NextUpIcon,
  ResetIcon,
  SortIcon,
  SortDescendingIcon,
  SettingsIcon,
  ShuffleIcon,
  SwipeViewIcon,
} from '../icons'
import { goalCurrent, goalSummary, isStatGoal } from '../lib/goals'
import {
  goalProgress,
  isListOrder,
  LIST_ORDER,
  SHUFFLE,
  sortListEntries,
} from '../lib/listEntrySort'
import {
  edgesAmong,
  pathwayStatus,
  predecessors,
  topologicalOrder,
  type PathwayStatus,
} from '../lib/pathway'
import { formatPassingInterface } from '../lib/passingInterface'
import { timeAgo } from '../lib/relativeTime'
import { invalidateGoals } from '../lib/invalidate'
import { trickHref } from '../lib/routes'
import type { SortStatus } from '../lib/urlState'
import { uuidv7 } from '../lib/uuid'
import { CreatableSelect } from './CreatableSelect'
import { DeleteConfirmModal } from './DeleteConfirmModal'
import { ErrorText } from './ErrorAlert'
import { GoalAchieveModal } from './GoalAchieveButton'
import { ListPathwayGraph } from './ListPathwayGraph'
import { MetricValueInput } from './MetricValueInput'
import { LayoutToggle, ResponsiveDataTable } from './ResponsiveDataTable'
import { TrickBatchActions } from './TrickBatchActions'
import { StatusMark } from './StatusMark'
import { TrickCard } from './TrickTable'
import { TrickPreview } from './TrickPreview'
import { shownWith } from '../lib/animatorSettings'
import type { PropKind } from '../lib/props'
import { useTranslation } from 'react-i18next'
import { matchesLabelOrSiteswap, matchesSearch } from '../lib/search'
import { FilterSearch } from './filters/FilterSearch'
import i18next from 'i18next'
import { noun } from '../lib/noun'

/** A list entry that is a trick, not a note. */
type TrickEntry = ListEntry & { trick: NonNullable<ListEntry['trick']> }

const isTrickEntry = (e: ListEntry): e is TrickEntry => e.trick !== undefined

/** Where a path leaves a choice, the easier trick first. */
const entryDifficulty = (e: ListEntry) => e.trick?.difficulty

/** What an entry is called: its trick's label, or a note's opening words. */
/** How many entries a list needs before it offers a search. */
const SEARCH_FROM = 10

function entryLabel(e: ListEntry, listProp?: PropKind) {
  if (e.trick) return trickLabel(e.trick, listProp)
  const note = e.note ?? ''
  return note
    ? i18next.t('lists.entries.noteVal', {
        val: note.length > 30 ? `${note.slice(0, 30)}...` : note,
      })
    : lowercaseFirst(noun('note', 1, 'title'))
}

/** An icon button's size: finger sized on a phone, compact beside a mouse. */
function useActionSize() {
  return useIsMobile() ? 'lg' : 'sm'
}

/** Goal progress is visible even when the viewer cannot change the list. */
function EntryGoalRow({ goal }: { goal: Goal }) {
  const { t } = useTranslation()
  const current = goalCurrent(goal)
  return (
    <Stack gap={2}>
      <Group gap="xs" wrap="nowrap" justify="space-between">
        <Text size="xs" c="dimmed">
          {goalSummary(goal)}
          {current != null ? t('common.nowCurrent', { current }) : ''}
        </Text>
        {!goal.achieved && isStatGoal(goal) && (
          <Text size="xs" c="dimmed">
            {Math.round(goal.progress * 100)}%
          </Text>
        )}
      </Group>
      <Progress
        value={goal.progress * 100}
        aria-label={t('lists.entries.progressGoalSummary', {
          goalSummary: goalSummary(goal),
        })}
        size="xs"
        color={goal.achieved ? achievedColor : partialColor}
      />
    </Stack>
  )
}

/** Sets a goal on one item of the list: what to reach on that trick. */
function AddEntryGoal({ list, entry }: { list: TrickList; entry: TrickEntry }) {
  const { t } = useTranslation()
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
      <Tooltip label={t('lists.entries.setGoalTrick')}>
        <Popover.Target>
          <ActionIcon
            size={size}
            color={neutralColor}
            aria-label={t('lists.entries.setGoalTrickLabel', {
              trickLabel: trickLabel(entry.trick, list.prop),
            })}
            onClick={toggle}
          >
            <GoalIcon size={14} />
          </ActionIcon>
        </Popover.Target>
      </Tooltip>
      <Popover.Dropdown p="xs">
        <Stack gap={6}>
          <Text size="xs" c="dimmed">
            {t('lists.entries.goal')} {trickLabel(entry.trick, list.prop)}
          </Text>
          <Group gap={4} wrap="wrap">
            <Select
              size="xs"
              aria-label={t('common.stat')}
              value={stat}
              onChange={(v) => setStat((v ?? 'best') as GoalStat)}
              data={[
                { value: 'best', label: t('common.best') },
                { value: 'mean', label: t('common.mean') },
                { value: 'total', label: t('common.total') },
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
              {t('lists.entries.setGoal')}
            </Button>
          </Group>
          <ErrorText error={add.error} maw={240} />
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}

/** Writes a note: a note item's text, or the note on a trick of the list. */
function NoteModal({
  opened,
  onClose,
  title,
  initial,
  required,
  onSave,
}: {
  opened: boolean
  onClose: () => void
  title: string
  initial: string
  /** A note item's text can't be empty; a trick's note can, which clears it. */
  required: boolean
  onSave: (note: string) => Promise<unknown>
}) {
  const { t } = useTranslation()
  const [note, setNote] = useState(initial)
  const save = useMutation({
    mutationFn: () => onSave(note.trim()),
    onSuccess: onClose,
  })
  return (
    <Modal opened={opened} onClose={onClose} title={title}>
      <Stack gap="sm">
        <Textarea
          label={noun('note', 1, 'title')}
          value={note}
          onChange={(e) => setNote(e.currentTarget.value)}
          autosize
          minRows={2}
          maxRows={8}
          maxLength={2000}
          data-autofocus
        />
        <ErrorText error={save.error} />
        <Group justify="flex-end" gap="xs">
          <Button variant="subtle" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            onClick={() => save.mutate()}
            loading={save.isPending}
            disabled={required && note.trim() === ''}
          >
            {t('common.save')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

/**
 * What the owner can do with one item: set a goal on a trick, and the rest
 * (its note, taking it off) behind the dots.
 */
function EntryActions({
  list,
  entry,
  onRemove,
}: {
  list: TrickList
  entry: ListEntry
  onRemove: () => void
}) {
  const { t } = useTranslation()
  const size = useActionSize()
  const queryClient = useQueryClient()
  const [editing, { open: edit, close: stopEditing }] = useDisclosure(false)
  const [achieving, setAchieving] = useState<Goal | null>(null)
  const [removing, setRemoving] = useState<Goal | null>(null)
  const removeGoal = useMutation({
    mutationFn: (goal: Goal) => removeGoalFromList(list.id, goal.id),
    onSuccess: () => invalidateGoals(queryClient),
  })
  const isNote = !isTrickEntry(entry)
  return (
    <Group gap={4} wrap="nowrap" justify="flex-end">
      {isTrickEntry(entry) ? <AddEntryGoal list={list} entry={entry} /> : null}
      <Menu position="bottom-end" withinPortal>
        <Tooltip label={t('common.moreActions')}>
          <Menu.Target>
            <ActionIcon
              size={size}
              aria-label={t('common.actionsLabel', {
                label: entryLabel(entry, list.prop),
              })}
            >
              <MoreIcon size={14} />
            </ActionIcon>
          </Menu.Target>
        </Tooltip>
        <Menu.Dropdown>
          <Menu.Item leftSection={<EditIcon size={14} />} onClick={edit}>
            {isNote || entry.note
              ? t('common.editNoun', {
                  noun: lowercaseFirst(noun('note', 1, 'title')),
                })
              : t('lists.entries.addA')}
          </Menu.Item>
          <Menu.Item
            {...dangerMenuItemProps}
            leftSection={<DeleteIcon size={14} />}
            onClick={onRemove}
          >
            {isNote ? t('lists.entries.removeNoteList') : t('lists.entries.removeTrickList')}
          </Menu.Item>
          {entry.goals.map((goal) => (
            <Fragment key={goal.id}>
              <Menu.Divider />
              <Menu.Label>{goalSummary(goal)}</Menu.Label>
              {!goal.achieved && !isStatGoal(goal) && (
                <Menu.Item
                  leftSection={<AchievedIcon size={14} />}
                  aria-label={t('lists.entries.markAchievedGoalSummary', {
                    goalSummary: goalSummary(goal),
                  })}
                  onClick={() => setAchieving(goal)}
                >
                  {t('common.markAchieved')}
                </Menu.Item>
              )}
              <Menu.Item
                leftSection={<DeleteIcon size={14} />}
                aria-label={t('lists.entries.removeGoalListGoalSummary', {
                  goalSummary: goalSummary(goal),
                })}
                onClick={() => setRemoving(goal)}
              >
                {t('lists.entries.removeGoalList')}
              </Menu.Item>
            </Fragment>
          ))}
        </Menu.Dropdown>
      </Menu>
      {achieving && <GoalAchieveModal goal={achieving} onClose={() => setAchieving(null)} />}
      {removing && (
        <DeleteConfirmModal
          opened
          onClose={() => setRemoving(null)}
          what="this goal from the list"
          verb="remove"
          reversible
          onConfirm={() => removeGoal.mutateAsync(removing)}
        >
          <Text size="sm">
            {t('lists.entries.goalStaysOnTrick', { goal: goalSummary(removing) })}
          </Text>
        </DeleteConfirmModal>
      )}
      {editing ? (
        <NoteModal
          opened
          onClose={stopEditing}
          title={
            isNote
              ? t('common.editNoun', {
                  noun: lowercaseFirst(noun('note', 1, 'title')),
                })
              : t('lists.entries.noteEntryLabel', {
                  entryLabel: entryLabel(entry, list.prop),
                })
          }
          initial={entry.note ?? ''}
          required={isNote}
          onSave={async (note) => {
            await setListItemNote(list.id, entry.id, note)
            await queryClient.invalidateQueries({ queryKey: listQueries.entries(list.id).queryKey })
          }}
        />
      ) : null}
    </Group>
  )
}

/**
 * Appends to the list: any readable trick (or a new one by name), or a
 * note between the tricks ("Get the 2-ball column steady first").
 */
function AddListItem({ listId, entries }: { listId: string; entries: ListEntry[] }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const tricks = useReadableTrickOptions()
  const [communitySearch, setCommunitySearch] = useState<string>()
  const [writing, { toggle: toggleNote, close: closeNote }] = useDisclosure(false)
  const onList = new Set(entries.filter(isTrickEntry).map((e) => e.trick.id))
  const options = tricks
    .filter((t) => !onList.has(t.id))
    .map((t) => ({ value: t.id, label: trickLabel(t), siteswap: t.siteswap }))

  const invalidate = () => queryClient.invalidateQueries({ queryKey: listQueries.all() })
  const add = useMutation({
    mutationFn: (trickId: string) => addListItem(listId, { id: uuidv7(), trickId }),
    onSuccess: invalidate,
  })
  const createAndAdd = useMutation({
    mutationFn: async (name: string) => {
      const trick = await createTrick(uuidv7(), await trickFieldsFromName(name))
      await addListItem(listId, { id: uuidv7(), trickId: trick.id })
    },
    onSuccess: () => {
      invalidate()
      queryClient.invalidateQueries({ queryKey: trickQueries.all() })
    },
  })
  return (
    <Stack gap={6}>
      <Group gap="xs" wrap="nowrap" align="flex-start">
        <Box flex={1} miw={0}>
          <CreatableSelect
            placeholder={withEllipsis(t('lists.entries.addTrick'))}
            aria-label={t('lists.entries.addTrick')}
            size="sm"
            data={options}
            value={null}
            onSelect={(id) => add.mutate(id)}
            onCreate={(name) => createAndAdd.mutate(name)}
            onCommunitySearch={setCommunitySearch}
            initialLimit={32}
            creating={add.isPending || createAndAdd.isPending}
          />
        </Box>
        <Tooltip label={t('lists.entries.addNoteBetween')}>
          <Button
            variant={writing ? 'light' : 'default'}
            leftSection={<ListNoteIcon size={14} />}
            onClick={toggleNote}
          >
            {noun('note', 1, 'title')}
          </Button>
        </Tooltip>
      </Group>
      {writing ? (
        <NoteModal
          opened
          onClose={closeNote}
          title={t('lists.entries.addNote')}
          initial=""
          required
          onSave={async (note) => {
            await addListItem(listId, { id: uuidv7(), note })
            await invalidate()
          }}
        />
      ) : null}
      <TrickSearchModal
        opened={communitySearch !== undefined}
        onClose={() => setCommunitySearch(undefined)}
        rows={tricks.map((trick) => ({ trick }))}
        communitySearch={communitySearch}
        exclude={onList}
        onPick={(trick) => add.mutate(trick.id)}
      />
      <ErrorText error={add.error ?? createAndAdd.error} />
    </Stack>
  )
}

/** A note item, as a row's name cell or a card's body. */
function NoteText({ note }: { note: string }) {
  return (
    <Group gap={6} wrap="nowrap" align="flex-start">
      <ListNoteIcon size={16} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden />
      <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
        {note}
      </Text>
    </Group>
  )
}

/** The note on a trick of the list, under its name. */
function TrickNote({ note }: { note: string }) {
  return (
    <Text size="xs" c="dimmed" style={{ whiteSpace: 'pre-wrap' }}>
      {note}
    </Text>
  )
}

/**
 * Under an item of a pathway list: where the viewer stands on it (next up,
 * done) and what it comes after. The viewer ticks what they can do in the
 * learning path layout (ListPathwayGraph).
 */
function PathwayHints({ state, after }: { state: PathwayStatus; after: string[] }) {
  const { t } = useTranslation()
  return (
    <Group gap="xs" wrap="wrap">
      {state === 'next' ? (
        <StatusMark icon={NextUpIcon} color={accentColor}>
          {t('common.next')}
        </StatusMark>
      ) : state === 'done' ? (
        <StatusMark icon={CompletedIcon} color={achievedColor}>
          {t('common.done')}
        </StatusMark>
      ) : null}
      {after.length > 0 ? (
        <Text size="xs" c="dimmed">
          {t('lists.entries.after', { after: after.join(', ') })}
        </Text>
      ) : null}
    </Group>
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
  orderPending,
  sortError,
}: {
  list: TrickList
  /** The list as shown, sorted. */
  sorted: ListEntry[]
  /** The list in its own order. */
  entries: ListEntry[]
  inListOrder: boolean
  onReset: () => void
  orderPending?: boolean
  sortError?: Error | null
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  // The order before a save, and the order saved: the undo holds while the
  // list is still in the saved order (a drag or an added trick ends it).
  const [saved, setSaved] = useState<{ before: string[]; after: string[] } | null>(null)
  const refetch = () =>
    queryClient.invalidateQueries({ queryKey: listQueries.entries(list.id).queryKey })
  const save = useMutation({
    mutationFn: ({ before, after }: { before: string[]; after: string[] }) =>
      setListOrder(list.id, before, after),
    onSuccess: async (_, order) => {
      await refetch()
      setSaved(order)
      onReset()
    },
    onError: refetch,
  })
  const undo = useMutation({
    mutationFn: ({ before, after }: { before: string[]; after: string[] }) =>
      setListOrder(list.id, after, before),
    onSuccess: async () => {
      setSaved(null)
      await refetch()
    },
    onError: () => {
      setSaved(null)
      return refetch()
    },
  })
  const ids = (es: ListEntry[]) => es.map((e) => e.id)

  const stillApplies =
    saved !== null &&
    saved.after.length === entries.length &&
    saved.after.every((id, i) => id === entries[i].id)
  // Once a confirmed change invalidates Undo, keep it dismissed if the list
  // eventually comes back to the same order.
  if (saved && !stillApplies && !orderPending && !save.isPending && !undo.isPending) {
    setSaved(null)
  }

  if (inListOrder) {
    if (!stillApplies && !undo.error) return null
    return (
      <Group gap="xs" justify="space-between" wrap="wrap">
        {stillApplies ? (
          <>
            <Text size="sm" c="dimmed">
              {t('lists.entries.savedListsOrder')}
            </Text>
            <Group gap="xs">
              <Button
                size="xs"
                variant="subtle"
                onClick={() => saved && undo.mutate(saved)}
                disabled={orderPending || save.isPending}
                loading={undo.isPending}
              >
                {t('common.undo')}
              </Button>
              <CloseButton
                size="sm"
                aria-label={t('lists.entries.keepNewOrder')}
                onClick={() => setSaved(null)}
              />
            </Group>
          </>
        ) : null}
        {undo.error ? (
          <ErrorText
            w="100%"
            error={staleListMessage(undo.error, t('lists.entries.nothingUndone'))}
          />
        ) : null}
      </Group>
    )
  }
  return (
    <Group gap="xs" justify="space-between" wrap="wrap">
      <Group gap={4}>
        {list.owned ? (
          <Tooltip label={t('lists.entries.makeSortLists')}>
            <Button
              size="xs"
              variant="light"
              onClick={() => {
                undo.reset()
                save.mutate({ before: ids(entries), after: ids(sorted) })
              }}
              disabled={orderPending || Boolean(sortError) || undo.isPending}
              loading={save.isPending}
              aria-label={t('lists.entries.saveListOrder')}
            >
              {t('common.save')}
            </Button>
          </Tooltip>
        ) : null}
        <Tooltip label={t('lists.entries.restoreListOrder')}>
          <ActionIcon aria-label={t('lists.entries.restoreListOrder')} onClick={onReset}>
            <ResetIcon size={16} />
          </ActionIcon>
        </Tooltip>
      </Group>
      <ErrorText w="100%" error={sortError} />
      {save.error ? (
        <ErrorText
          w="100%"
          error={staleListMessage(save.error, t('lists.entries.saveAgainKeep'))}
        />
      ) : null}
    </Group>
  )
}

const listColumns = {
  name: 'Name',
  siteswap: 'Notation',
  passingInterface: 'Passing Interface',
  props: 'Props',
  difficulty: 'Difficulty',
  progress: 'Goals',
  lastPracticedAt: 'Last practiced',
  createdAt: 'Added',
}

/**
 * The items on a list's own page, tricks and the notes between them: as
 * cards or as a table (the user's Cards / Table
 * choice), each trick with its note and the goals the list sets on it, in
 * the list's order or sorted by a column (`sort`, the page's URL state;
 * notes then go last). The owner adds tricks and notes, drags them into
 * order (in either layout, in the list's order only), keeps a sort as the
 * list's order, writes notes, sets goals and removes items; anyone signed
 * in can act on all the tricks at once.
 */
export function ListEntries({
  list,
  sort = LIST_ORDER,
  onSortChange,
  view = null,
  onViewChange,
  onSwipe,
  search = '',
  onSearchChange,
}: {
  list: TrickList
  /** How the tricks are shown; the list's own order by default. */
  sort?: SortStatus
  onSortChange?: (sort: SortStatus) => void
  /** A pathway list's graph, or null for the list; the page's URL state. */
  view?: 'graph' | null
  onViewChange?: (view: 'graph' | null) => void
  /**
   * An experiment: offers "Swipe through" beside the batch actions, to open
   * the list as full-screen cards (TrickSwipeView), swiped on a phone and
   * stepped through with the arrow keys on a computer.
   */
  onSwipe?: () => void
  /** Narrows the entries to those whose name, siteswap or note matches; the page's URL state. */
  search?: string
  onSearchChange?: (search: string) => void
}) {
  const { t } = useTranslation()
  const loggedIn = Boolean(useCurrentUser().data)
  const queryClient = useQueryClient()
  const key = listQueries.entries(list.id).queryKey
  const entriesQuery = useQuery(listQueries.entries(list.id))
  const [moveError, setMoveError] = useState<string | null>(null)
  // Which shuffle: a new one on every visit, and on a click of the shuffle button.
  const [shuffleSeed, setShuffleSeed] = useState(() => Math.floor(Math.random() * 2 ** 31))
  const shuffling = sort.columnAccessor === SHUFFLE

  const move = useMutation({
    mutationFn: (args: {
      itemId: string
      after?: string
      before?: string
      reordered: ListEntry[]
    }) => moveInList(list.id, args.itemId, { after: args.after, before: args.before }),
    onMutate: async ({ reordered }) => {
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<ListEntry[]>(key)
      queryClient.setQueryData(key, reordered)
      setMoveError(null)
      return previous
    },
    onError: (err, _, previous) => {
      queryClient.setQueryData(key, previous)
      setMoveError(
        err instanceof HTTPError && err.response.status === 409
          ? t('lists.entries.changedElsewhere')
          : errorMessage(err),
      )
    },
    // A move can rebalance every position, including the other neighbours.
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
    meta: { showsError: true },
  })
  const isPathway = list.mode === 'pathway'
  const pathwayQuery = useQuery({ ...listQueries.pathway(list.id), enabled: isPathway })
  const refreshPathway = () =>
    queryClient.invalidateQueries({ queryKey: listQueries.pathway(list.id).queryKey })
  const changeMode = useMutation({
    mutationFn: (mode: ListMode) => setListMode(list.id, mode),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: listQueries.all() }),
  })
  const changeEdge = useMutation({
    mutationFn: ({ from, to, add }: { from: string; to: string; add: boolean }) =>
      add ? addListEdge(list.id, from, to) : removeListEdge(list.id, from, to),
    onSettled: refreshPathway,
  })
  const tick = useMutation({
    mutationFn: ({ itemId, ticked }: { itemId: string; ticked: boolean }) =>
      tickListItem(list.id, itemId, ticked),
    onSettled: refreshPathway,
  })
  const [editingEdges, setEditingEdges] = useState(false)
  const [layout, setLayout] = useTableLayout()
  // When an item was added is rarely what one looks for: hidden until asked for.
  const [hiddenColumns, setHiddenColumns] = useLocalStorage<string[]>({
    key: 'list-hidden-columns',
    defaultValue: ['createdAt'],
  })
  const [showPassingInterface, setShowPassingInterface] = useLocalStorage({
    key: 'list-show-passing-interface',
    defaultValue: false,
  })
  const columnVisible = (key: string) =>
    key === 'passingInterface' ? showPassingInterface : !hiddenColumns.includes(key)
  // The server leaves a public list's goals out for everyone but its owner.
  const entries = entriesQuery.data ?? []
  const hasPassingInterfaces = entries.some((entry) => Boolean(entry.passingInterface))
  const hasGoals = entries.some((e) => e.goals.length > 0)
  // Goals only on a list that sets some, Last practiced only for a viewer with practice.
  const columns = Object.entries(listColumns).filter(
    ([key]) =>
      (key !== 'lastPracticedAt' || loggedIn) &&
      (key !== 'progress' || hasGoals) &&
      (key !== 'passingInterface' || hasPassingInterfaces),
  )
  const remove = useMutation({
    mutationFn: (itemId: string) => removeListItem(list.id, itemId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: key })
      queryClient.invalidateQueries({ queryKey: listQueries.all() })
    },
  })

  const tricks = entries.filter(isTrickEntry)
  const trickIds = tricks.map((e) => e.trick.id)
  const inListOrder = isListOrder(sort)
  const sortError =
    sort.columnAccessor === 'lastPracticedAt' && !loggedIn
      ? new Error('Sign in to sort by last practiced.')
      : null
  const lastPracticed = new Map(tricks.map((e) => [e.trick.id, e.lastPracticedAt ?? null]))
  const edges = isPathway
    ? (pathwayQuery.data?.edges ?? [])
    : entries.slice(1).map((entry, i) => ({ from: entries[i].id, to: entry.id }))
  // A pathway in its own order is shown in a valid learning order, not by position.
  const sorted = sortError
    ? entries
    : isPathway && inListOrder
      ? topologicalOrder(entries, edges, entryDifficulty)
      : sortListEntries(entries, sort, lastPracticed, shuffleSeed)
  const searching = search.trim() !== ''
  const shown = searching
    ? sorted.filter(
        (e) =>
          matchesLabelOrSiteswap(entryLabel(e, list.prop), e.trick?.siteswap, search) ||
          matchesSearch(e.note ?? '', search),
      )
    : sorted
  const orderPending = move.isPending || entriesQuery.isPending || entriesQuery.isError
  const ticked = new Set(pathwayQuery.data?.ticked ?? [])
  const status = pathwayStatus(entries, edges, ticked)
  const labels = new Map(entries.map((e) => [e.id, entryLabel(e, list.prop)]))
  const before = predecessors(
    edgesAmong(
      edges,
      entries.map((e) => e.id),
    ),
  )
  // The learning path layout needs a path: one stored on the list, or, for
  // its owner, the list's order as a chain to start one from.
  const canShowPath = isPathway || list.owned
  const showGraph = view === 'graph' && canShowPath
  const hints = (entry: ListEntry) =>
    isPathway && pathwayQuery.data ? (
      <PathwayHints
        state={status.get(entry.id) ?? 'later'}
        after={(before.get(entry.id) ?? []).map((id) => labels.get(id) ?? '')}
      />
    ) : null

  const handleMove = (from: number, to: number) => {
    if (orderPending) return
    const reordered = arrayMove(entries, from, to)
    // Send the neighbours' positions so the server can key the moved item between them.
    move.mutate({
      itemId: entries[from].id,
      reordered,
      after: reordered[to - 1]?.position,
      before: reordered[to + 1]?.position,
    })
  }
  const actions = (entry: ListEntry) =>
    list.owned ? (
      <EntryActions list={list} entry={entry} onRemove={() => remove.mutate(entry.id)} />
    ) : null

  return (
    <Stack gap="xs" data-tour="list-entries">
      {list.owned ? <AddListItem listId={list.id} entries={entries} /> : null}
      {tricks.length > 0 && (loggedIn || onSwipe) ? (
        <Group gap="xs" data-testid="list-batch-actions">
          {loggedIn ? (
            <>
              <Text size="sm" c="dimmed">
                {t('lists.entries.countTricks', { count: tricks.length })}
              </Text>
              <TrickBatchActions trickIds={trickIds} listId={list.owned ? list.id : undefined} />
            </>
          ) : null}
          {onSwipe ? (
            <Button
              size="xs"
              variant="light"
              leftSection={<SwipeViewIcon size={14} />}
              onClick={onSwipe}
            >
              {t('common.swipe')}
            </Button>
          ) : null}
        </Group>
      ) : null}
      {entries.length > 0 && (
        <Group gap="xs" justify="space-between">
          {!showGraph && onSortChange && entries.length > 1 && (
            <Group gap={4}>
              {shuffling ? (
                <Tooltip label={t('lists.entries.shuffleAgain')}>
                  <ActionIcon
                    variant="default"
                    aria-label={t('lists.entries.shuffleAgain')}
                    onClick={() => setShuffleSeed(Math.floor(Math.random() * 2 ** 31))}
                  >
                    <ShuffleIcon size={16} />
                  </ActionIcon>
                </Tooltip>
              ) : (
                <Tooltip
                  label={
                    sort.direction === 'asc'
                      ? t('lists.entries.sortDescending')
                      : t('lists.entries.sortAscending')
                  }
                >
                  <ActionIcon
                    variant="default"
                    aria-label={
                      sort.direction === 'asc'
                        ? t('lists.entries.sortDescending')
                        : t('lists.entries.sortAscending')
                    }
                    disabled={inListOrder}
                    onClick={() =>
                      onSortChange({
                        ...sort,
                        direction: sort.direction === 'asc' ? 'desc' : 'asc',
                      })
                    }
                  >
                    {sort.direction === 'asc' ? (
                      <SortIcon size={16} />
                    ) : (
                      <SortDescendingIcon size={16} />
                    )}
                  </ActionIcon>
                </Tooltip>
              )}
              <Select
                aria-label={t('common.sort')}
                size="xs"
                w={152}
                allowDeselect={false}
                data={[
                  { value: 'position', label: t('lists.entries.order') },
                  { value: SHUFFLE, label: t('lists.entries.shuffle') },
                  ...columns.map(([value, label]) => ({ value, label })),
                ]}
                value={String(sort.columnAccessor)}
                onChange={(key) =>
                  key &&
                  onSortChange(
                    key === 'position'
                      ? LIST_ORDER
                      : { columnAccessor: key, direction: sort.direction },
                  )
                }
              />
              <SortBar
                list={list}
                sorted={sorted}
                entries={entries}
                inListOrder={inListOrder}
                sortError={sortError}
                orderPending={orderPending}
                onReset={() => onSortChange(LIST_ORDER)}
              />
            </Group>
          )}
          {showGraph && list.owned && (
            <Group gap="xs">
              <Switch
                size="sm"
                label={t('common.editNoun', {
                  noun: lowercaseFirst(t('lists.entries.connections')),
                })}
                checked={editingEdges}
                disabled={changeMode.isPending}
                onChange={(e) => {
                  if (e.currentTarget.checked && !isPathway)
                    changeMode.mutate('pathway', { onSuccess: () => setEditingEdges(true) })
                  else setEditingEdges(e.currentTarget.checked)
                }}
              />
              {isPathway && editingEdges && (
                <Button
                  size="xs"
                  variant="subtle"
                  onClick={() =>
                    changeMode.mutate('sequence', {
                      onSuccess: () => {
                        setEditingEdges(false)
                        onViewChange?.(null)
                      },
                    })
                  }
                >
                  {t('lists.entries.useListOrder')}
                </Button>
              )}
            </Group>
          )}
          <Group gap={4} ml="auto">
            <LayoutToggle
              layout={layout}
              graphShown={showGraph}
              onShowGraph={canShowPath ? () => onViewChange?.('graph') : undefined}
              onChange={(next) => {
                setLayout(next)
                setEditingEdges(false)
                onViewChange?.(null)
              }}
            />
          </Group>
        </Group>
      )}
      {/* A long list on a phone, where the browser's find is out of reach. */}
      {onSearchChange && !showGraph && (entries.length >= SEARCH_FROM || searching) ? (
        <FilterSearch
          size="xs"
          aria-label={t('lists.entries.searchList')}
          placeholder={t('lists.entries.searchList')}
          value={search}
          onChange={onSearchChange}
        />
      ) : null}
      <ErrorText
        error={changeMode.error ?? changeEdge.error ?? (showGraph ? pathwayQuery.error : null)}
      />
      {moveError ? (
        <Alert color={warningColor} withCloseButton onClose={() => setMoveError(null)}>
          {moveError}
        </Alert>
      ) : null}
      {entriesQuery.isLoading ? <Loader /> : null}
      {entriesQuery.isError ? (
        <ErrorText error={new Error('Could not load the current list order.')} />
      ) : null}
      {entriesQuery.data && entries.length === 0 ? (
        <Text size="sm" c="dimmed">
          {list.owned ? t('lists.entries.nothingListYet') : t('common.listEmpty')}
        </Text>
      ) : null}
      {showGraph && entriesQuery.data ? (
        !isPathway || pathwayQuery.data ? (
          <ListPathwayGraph
            listId={list.visibility !== 'private' ? list.id : undefined}
            listProp={list.prop}
            entries={entries}
            edges={edges}
            suggestions={pathwayQuery.data?.suggestions ?? []}
            status={status}
            editable={list.owned && editingEdges}
            onAddEdge={(from, to) => changeEdge.mutate({ from, to, add: true })}
            onRemoveEdge={(from, to) => changeEdge.mutate({ from, to, add: false })}
            tick={
              isPathway && loggedIn
                ? {
                    ticked,
                    canTick: (entry) => entry.goals.length === 0,
                    onTick: (itemId, value) => tick.mutate({ itemId, ticked: value }),
                  }
                : undefined
            }
          />
        ) : pathwayQuery.isError ? null : (
          <Loader />
        )
      ) : null}
      {!showGraph && searching && shown.length === 0 ? (
        <Text size="sm" c="dimmed">
          {t('tricks.noTricksMatch')}
        </Text>
      ) : null}
      {!showGraph && shown.length > 0 ? (
        // No pagination: the list is in the owner's order, and a drag cannot cross a page.
        <ResponsiveDataTable<ListEntry>
          records={shown}
          externalToolbar
          idAccessor={(e) => e.id}
          // A drag reorders the list itself, so it only makes sense in the list's order.
          sortable={
            list.owned && inListOrder && !isPathway && !searching
              ? {
                  onMove: handleMove,
                  handleLabel: (e) =>
                    t('lists.entries.dragEntryLabelReorder', {
                      entryLabel: entryLabel(e, list.prop),
                    }),
                  disabled: orderPending,
                }
              : undefined
          }
          {...(onSortChange
            ? { sortStatus: sort, onSortStatusChange: onSortChange }
            : { sortStatus: undefined, onSortStatusChange: undefined })}
          renderCard={(entry) =>
            isTrickEntry(entry) ? (
              <Stack gap={4}>
                <Group align="flex-start" wrap="nowrap" justify="space-between">
                  <TrickCard
                    row={entry}
                    linked
                    listId={
                      list.visibility !== 'private' && !entry.trick.community ? list.id : undefined
                    }
                    listProp={list.prop}
                    passingInterface={
                      showPassingInterface || sort.columnAccessor === 'passingInterface'
                        ? entry.passingInterface
                        : undefined
                    }
                    withoutLastPracticed
                  />
                  {actions(entry)}
                </Group>
                {entry.note ? <TrickNote note={entry.note} /> : null}
                {hints(entry)}
              </Stack>
            ) : (
              <Stack gap={4}>
                <Group justify="space-between" wrap="nowrap" align="flex-start">
                  <NoteText note={entry.note ?? ''} />
                  {actions(entry)}
                </Group>
                {hints(entry)}
              </Stack>
            )
          }
          rowExpansion={{
            trigger: 'always',
            expandable: ({ record }) => record.goals.length > 0,
            content: ({ record }) => (
              <Stack gap={4} px="sm" py={6}>
                {record.goals.map((g) => (
                  <EntryGoalRow key={g.id} goal={g} />
                ))}
              </Stack>
            ),
          }}
          withTableBorder
          verticalSpacing="xs"
          columns={[
            {
              accessor: 'name',
              sortable: true,
              title: t('common.name'),
              render: (entry) =>
                isTrickEntry(entry) ? (
                  <Stack gap={2}>
                    <TrickPreview
                      trickId={entry.trick.id}
                      trick={shownWith(entry.trick, list.prop)}
                    >
                      <Anchor
                        component={Link}
                        to={trickHref(
                          entry.trick.id,
                          list.visibility !== 'private' && !entry.trick.community
                            ? list.id
                            : undefined,
                          entry.trick.prop ? undefined : list.prop,
                        )}
                        size="sm"
                        fw={500}
                      >
                        {trickLabel(entry.trick, list.prop)}
                      </Anchor>
                    </TrickPreview>
                    {entry.note ? <TrickNote note={entry.note} /> : null}
                    {hints(entry)}
                  </Stack>
                ) : (
                  <Stack gap={2}>
                    <NoteText note={entry.note ?? ''} />
                    {hints(entry)}
                  </Stack>
                ),
            },
            {
              accessor: 'siteswap',
              hidden: hiddenColumns.includes('siteswap'),
              sortable: true,
              title: t('common.notation'),
              render: ({ trick }) =>
                trick?.siteswap ? (
                  <Badge variant="outline" size="sm" tt="none">
                    {trick.siteswap}
                  </Badge>
                ) : null,
            },
            {
              accessor: 'passingInterface',
              hidden: !hasPassingInterfaces || !showPassingInterface,
              sortable: true,
              title: listColumns.passingInterface,
              render: ({ passingInterface }) =>
                passingInterface ? formatPassingInterface(passingInterface) : null,
            },
            {
              accessor: 'props',
              hidden: hiddenColumns.includes('props'),
              sortable: true,
              title: noun('prop', 2, 'title'),
              textAlign: 'right',
              render: ({ trick }) => trick?.props ?? '',
            },
            {
              accessor: 'difficulty',
              hidden: hiddenColumns.includes('difficulty'),
              sortable: true,
              title: t('common.difficulty'),
              textAlign: 'right',
              render: ({ trick }) => trick?.difficulty ?? '',
            },
            {
              accessor: 'progress',
              hidden: !hasGoals || hiddenColumns.includes('progress'),
              sortable: true,
              title: noun('goal', 2, 'title'),
              textAlign: 'right',
              render: (entry) => {
                const progress = goalProgress(entry)
                return progress === undefined ? '' : `${Math.round(progress * 100)}%`
              },
            },
            {
              accessor: 'lastPracticedAt',
              hidden: !loggedIn || hiddenColumns.includes('lastPracticedAt'),
              sortable: true,
              title: t('common.lastPracticed'),
              render: ({ trick }) => {
                if (!trick) return null
                const at = lastPracticed.get(trick.id)
                return (
                  <Text size="sm" c="dimmed">
                    {at ? timeAgo(at) : t('common.never')}
                  </Text>
                )
              },
            },
            {
              accessor: 'createdAt',
              hidden: hiddenColumns.includes('createdAt'),
              sortable: true,
              title: t('common.added'),
              render: ({ trick, createdAt }) =>
                trick ? (
                  <Text size="sm" c="dimmed">
                    {timeAgo(createdAt)}
                  </Text>
                ) : null,
            },
            {
              accessor: 'actions',
              title: (
                <Menu closeOnItemClick={false} position="bottom-end">
                  <Tooltip label={t('lists.entries.tableSettings')}>
                    <Menu.Target>
                      <ActionIcon variant="default" aria-label={t('lists.entries.tableSettings')}>
                        <SettingsIcon size={16} />
                      </ActionIcon>
                    </Menu.Target>
                  </Tooltip>
                  <Menu.Dropdown>
                    <Menu.Label>{t('lists.entries.visibleColumns')}</Menu.Label>
                    {columns
                      .filter(([key]) => key !== 'name')
                      .map(([key, label]) => (
                        <Menu.CheckboxItem
                          key={key}
                          checked={columnVisible(key)}
                          onChange={(visible) => {
                            if (key === 'passingInterface') setShowPassingInterface(visible)
                            else {
                              setHiddenColumns((prev) =>
                                visible ? prev.filter((c) => c !== key) : [...prev, key],
                              )
                            }
                          }}
                        >
                          {label}
                        </Menu.CheckboxItem>
                      ))}
                  </Menu.Dropdown>
                </Menu>
              ),
              textAlign: 'right',
              render: (entry) => actions(entry),
            },
          ]}
        />
      ) : null}
    </Stack>
  )
}
