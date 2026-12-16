import {
  ActionIcon,
  Anchor,
  Button,
  Group,
  Menu,
  Modal,
  Stack,
  Text,
  TextInput,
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
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  AddIcon,
  AlarmIcon,
  BarIcon,
  DeleteIcon,
  DragHandleIcon,
  PlanNoteIcon,
  ReviewSlotIcon,
} from '../icons'
import { ErrorAlert, ErrorText } from './ErrorAlert'
import { trickLabel } from '../api/tricks'
import type { Bar, PlanEntryKind, Trick, TrickConstraints } from '../api/types'
import { barPresets, entryProgress, volumePresets } from '../lib/bar'
import { entryTrickIds } from '../lib/plan'
import { trickHref } from '../lib/routes'
import { uuidv7 } from '../lib/uuid'
import { alarmColor, dangerMenuItemProps, dueColor, neutralColor, warningColor } from '../colors'
import { BarMark, BarEditor } from './BarEditor'
import { MoreActionsMenu } from './MoreActionsMenu'
import { TrickPicker } from './TrickPicker'
import { StatusMark } from './StatusMark'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'

/**
 * One ordered entry of a plan or a template: a trick to practise, a note
 * ("stretch 5 minutes"), or a review slot the scheduler fills. The two
 * tables are separate but their entries carry the same fields, so the
 * editor below serves both.
 */
export interface PlanListEntry {
  id: string
  kind: PlanEntryKind
  trickId: string | null
  trick?: Trick
  note: string | null
  /** The bar in force, whether this entry's own or the trick's criterion. */
  bar: Bar | null
  fromOverride: boolean
  alarm: boolean
  /**
   * Where the session stands against the bar, for a plan being run; a
   * template entry and a plan not yet run have none (the plan withholds
   * the server's 0). The row only reads it
   * to know whether its trailing content already states the bar.
   */
  achieved?: number | null
  /**
   * When the alarm would ring, for a plan's entry; a template has none. A
   * row with one has the alarm's own bell in its trailing content, so it
   * does not say "Alarm" as well.
   */
  ringsAt?: number | null
}

/** What a plan entry asks for, as a new entry is created. */
export interface NewEntry {
  id: string
  kind: PlanEntryKind
  trickId?: string
  note?: string
}

/** The four calls that change an ordered entry list, for a plan or a template. */
export interface PlanEntryApi<E extends PlanListEntry> {
  add: (input: NewEntry) => Promise<E>
  update: (
    id: string,
    fields: { note: string | null; bar: Bar | null; alarm?: boolean },
  ) => Promise<E>
  move: (id: string, neighbours: { afterId: string | null; beforeId: string | null }) => Promise<E>
  remove: (id: string) => Promise<void>
}

interface PlanEntryListProps<E extends PlanListEntry> {
  entries: E[]
  /** The query the entries come from, invalidated after every change. */
  queryKey: readonly unknown[]
  api: PlanEntryApi<E>
  /** Where the session stands against the entry, and the tick button: a plan has it, a template does not. */
  trailing?: (entry: E, actions: { editBar: () => void; trick?: Trick }) => ReactNode
  /** More items for each entry's dots menu, between the bar and Remove; `done` refreshes the list. */
  entryMenuItems?: (entry: E, done: () => void) => ReactNode
  /** The menu's Remove item: "Remove from the plan" by default, "Remove from the routine" on a routine. */
  removeLabel?: string
  editable?: boolean
  emptyText?: string
  /** The plan's or routine's training constraints, which the trick picker puts first. */
  constraints?: TrickConstraints
  /** The constraints button, among the add actions. */
  constraintsControl?: ReactNode
}

function EntryName({ entry, trick }: { entry: PlanListEntry; trick: Trick | undefined }) {
  const { t } = useTranslation()
  if (entry.kind === 'review_slot') {
    return (
      <Group gap={4} wrap="nowrap" flex={1} miw={0}>
        <ReviewSlotIcon size={14} />
        <Text size="sm" c="dimmed">
          {t('list.reviewSlot', 'Review slot')}
        </Text>
      </Group>
    )
  }
  if (entry.kind === 'note') {
    return (
      <Group gap={4} wrap="nowrap" flex={1} miw={0}>
        <PlanNoteIcon size={14} />
        <Text size="sm">{entry.note}</Text>
      </Group>
    )
  }
  if (!trick) {
    return (
      <Text size="sm" c="dimmed" flex={1}>
        {t('shared.trick', 'Trick')}
      </Text>
    )
  }
  return (
    <Anchor component={Link} to={trickHref(trick.id)} size="sm" flex={1} truncate>
      {trickLabel(trick)}
    </Anchor>
  )
}

/** The dialog that sets, changes, or clears an entry's own bar. */
function EntryBarModal<E extends PlanListEntry>({
  entry,
  trick,
  api,
  onChanged,
  opened,
  onClose,
}: {
  entry: E
  trick: Trick | undefined
  api: PlanEntryApi<E>
  onChanged: () => void
  opened: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const save = useMutation({
    mutationFn: (fields: { bar: Bar | null; alarm: boolean }) =>
      api.update(entry.id, { note: entry.note, bar: fields.bar, alarm: fields.alarm }),
    onSuccess: () => {
      onClose()
      onChanged()
    },
    meta: { showsError: true },
  })

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={entry.bar ? t('list.changeTheBar', 'Change the bar') : t('list.setABar', 'Set a bar')}
      size="sm"
    >
      <Stack gap="xs">
        <Text size="xs" c="dimmed">
          {entry.achieved != null
            ? t('list.entryProgressSoFar', '{{entryProgress}} so far.', {
                entryProgress: entryProgress(entry),
              })
            : ''}
          {entry.fromOverride
            ? t(
                'list.thisEntrysOwnBarWhichDecidesWhenItIs',
                "This entry's own bar, which decides when it is ticked off.",
              )
            : entry.bar
              ? t(
                  'list.theTricksOwnBarSavingHereGivesThisEntry',
                  "The trick's own bar. Saving here gives this entry one of its own instead.",
                )
              : t(
                  'list.whatCountsAsHavingPractisedItInThis',
                  'What counts as having practised it in this session.',
                )}
        </Text>
        <BarEditor
          value={entry.bar}
          siteswap={trick?.siteswap}
          withAlarm
          alarm={entry.alarm}
          presets={[...barPresets(trick?.props), ...volumePresets]}
          pending={save.isPending}
          error={save.error}
          onSave={(bar, alarm) => save.mutate({ bar, alarm })}
          onClear={entry.fromOverride ? () => save.mutate({ bar: null, alarm: false }) : undefined}
          clearLabel={t('list.useTheTricksBar', "Use the trick's bar")}
        />
      </Stack>
    </Modal>
  )
}

function EntryRow<E extends PlanListEntry>({
  entry,
  api,
  editable,
  trailing,
  menuItems,
  removeLabel,
  onChanged,
}: {
  entry: E
  api: PlanEntryApi<E>
  editable: boolean
  trailing?: (entry: E, actions: { editBar: () => void; trick?: Trick }) => ReactNode
  menuItems?: (entry: E, done: () => void) => ReactNode
  removeLabel: string
  onChanged: () => void
}) {
  const { t } = useTranslation()
  const [editingBar, setEditingBar] = useState(false)
  const trick = entry.trick
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: entry.id,
    disabled: !editable,
  })
  const remove = useMutation({ mutationFn: () => api.remove(entry.id), onSuccess: onChanged })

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
      data-entry-kind={entry.kind}
    >
      {editable ? (
        <ActionIcon
          color={neutralColor}
          size="sm"
          aria-label={t('shared.dragToReorder', 'Drag to reorder')}
          // PointerSensor only sees a touch drag if the browser is told
          // not to scroll from the handle instead (dnd-kit's touch-action
          // requirement), which is why reordering did nothing on a phone.
          style={{ cursor: 'grab', touchAction: 'none' }}
          {...attributes}
          {...listeners}
        >
          <DragHandleIcon size={14} />
        </ActionIcon>
      ) : null}
      <EntryName entry={entry} trick={trick} />
      {entry.bar && entry.achieved == null ? (
        // A running plan's entry shows its progress bar instead, which opens
        // the bar to change.
        <BarMark bar={entry.bar} fromOverride={entry.fromOverride} />
      ) : null}
      {entry.alarm && entry.ringsAt == null ? (
        <StatusMark
          icon={AlarmIcon}
          color={alarmColor}
          tooltip={t('list.ringsWhenTheTimeIsUp', 'Rings when the time is up')}
        >
          {t('list.alarm', 'Alarm')}
        </StatusMark>
      ) : null}
      {trailing?.(entry, { editBar: () => setEditingBar(true), trick })}
      {editable ? (
        <MoreActionsMenu
          label={trick ? trickLabel(trick) : t('list.thisEntry', 'this entry')}
          compact
        >
          {entry.kind !== 'note' ? (
            <Menu.Item leftSection={<BarIcon size={14} />} onClick={() => setEditingBar(true)}>
              {entry.bar
                ? t('list.changeTheBar', 'Change the bar')
                : t('list.setABar', 'Set a bar')}
            </Menu.Item>
          ) : null}
          {menuItems?.(entry, onChanged)}
          <Menu.Divider />
          <Menu.Item
            {...dangerMenuItemProps}
            leftSection={<DeleteIcon size={14} />}
            onClick={() => remove.mutate()}
          >
            {removeLabel}
          </Menu.Item>
        </MoreActionsMenu>
      ) : null}
      {editingBar ? (
        <EntryBarModal
          entry={entry}
          trick={trick}
          api={api}
          onChanged={onChanged}
          opened
          onClose={() => setEditingBar(false)}
        />
      ) : null}
    </Group>
  )
}

/** Appends a trick, a note, or a review slot. New entries go at the end and are dragged into place. */
function AddEntry<E extends PlanListEntry>({
  api,
  entries,
  onChanged,
  constraints,
  constraintsControl,
}: {
  api: PlanEntryApi<E>
  /** What the list already holds, so the picker does not offer a trick twice. */
  entries: E[]
  onChanged: () => void
  constraints?: TrickConstraints
  constraintsControl?: ReactNode
}) {
  const { t } = useTranslation()
  const [adding, setAdding] = useState<'trick' | 'note' | null>(null)
  // While the advanced search adds several tricks, the picker around it stays.
  const [searching, setSearching] = useState(false)
  const [note, setNote] = useState('')
  const add = useMutation({
    mutationFn: (input: NewEntry) => api.add(input),
    onSuccess: () => {
      if (!searching) setAdding(null)
      setNote('')
      onChanged()
    },
    meta: { showsError: true },
  })

  return (
    <Stack gap={6}>
      <Group gap={2}>
        <Button
          size="compact-sm"
          variant={adding === 'trick' ? 'light' : 'subtle'}
          leftSection={<AddIcon size={14} />}
          onClick={() => setAdding(adding === 'trick' ? null : 'trick')}
        >
          {t('shared.trick', 'Trick')}
        </Button>
        <Button
          size="compact-sm"
          variant={adding === 'note' ? 'light' : 'subtle'}
          leftSection={<PlanNoteIcon size={14} />}
          onClick={() => setAdding(adding === 'note' ? null : 'note')}
        >
          {t('shared.note', 'Note')}
        </Button>
        <Tooltip
          label={t(
            'list.aSpaceForTheSchedulerToFillFromTheReview',
            'A space for the scheduler to fill from the review queue',
          )}
        >
          <Button
            size="compact-sm"
            variant="subtle"
            color={dueColor}
            leftSection={<ReviewSlotIcon size={14} />}
            onClick={() => add.mutate({ id: uuidv7(), kind: 'review_slot' })}
            loading={add.isPending && add.variables?.kind === 'review_slot'}
          >
            {t('list.reviewSlot', 'Review slot')}
          </Button>
        </Tooltip>
        {constraintsControl}
      </Group>

      {adding === 'trick' ? (
        <TrickPicker
          value=""
          onChange={(trickId) => add.mutate({ id: uuidv7(), kind: 'trick', trickId })}
          placeholder={t('shared.whichTrick', 'Which trick?')}
          exclude={entryTrickIds(entries)}
          constraints={constraints}
          multiple
          onAdvancedChange={(open) => {
            setSearching(open)
            if (!open) setAdding(null)
          }}
        />
      ) : null}
      {adding === 'note' ? (
        <Group gap="xs">
          <TextInput
            size="xs"
            placeholder={t('list.stretch5Minutes', 'Stretch 5 minutes')}
            aria-label={t('shared.note', 'Note')}
            value={note}
            onChange={(e) => setNote(e.currentTarget.value)}
            w={240}
            data-autofocus
          />
          <Button
            size="xs"
            onClick={() => add.mutate({ id: uuidv7(), kind: 'note', note: note.trim() })}
            disabled={note.trim() === ''}
            loading={add.isPending && add.variables?.kind === 'note'}
          >
            {t('common:add', 'Add')}
          </Button>
        </Group>
      ) : null}
      <ErrorText error={add.error} />
    </Stack>
  )
}

/**
 * A plan's or a template's entries in order: drag to reorder, each with
 * the bar it is held to, and the buttons to add, re-bar and drop them.
 * The order reuses the same fractional-index move the trick lists do, so
 * only the dragged entry is written.
 */
export function PlanEntryList<E extends PlanListEntry>({
  entries,
  queryKey,
  api,
  trailing,
  entryMenuItems,
  removeLabel = i18next.t('list.removeFromThePlan', 'Remove from the plan'),
  editable = true,
  emptyText = i18next.t('list.nothingPlannedYet', 'Nothing planned yet.'),
  constraints,
  constraintsControl,
}: PlanEntryListProps<E>) {
  const queryClient = useQueryClient()
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const refresh = () => queryClient.invalidateQueries({ queryKey })

  const move = useMutation({
    mutationFn: (args: { id: string; afterId: string | null; beforeId: string | null }) =>
      api.move(args.id, { afterId: args.afterId, beforeId: args.beforeId }),
    meta: { showsError: true },
    // Either way the server's order is the one to trust afterwards.
    onSettled: refresh,
  })

  const ids = entries.map((e) => e.id)
  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    const from = ids.indexOf(String(active.id))
    const to = ids.indexOf(String(over.id))
    if (from < 0 || to < 0) return
    const reordered = arrayMove(entries, from, to)
    // Optimistic: show the new order now, then name the neighbours it
    // landed between so the server can key it in one write.
    queryClient.setQueryData<E[]>(queryKey, reordered)
    move.mutate({
      id: String(active.id),
      afterId: reordered[to - 1]?.id ?? null,
      beforeId: reordered[to + 1]?.id ?? null,
    })
  }

  return (
    <Stack gap="xs">
      <ErrorAlert
        error={move.error}
        color={warningColor}
        compact
        withCloseButton
        onClose={() => move.reset()}
      />
      {entries.length === 0 ? (
        <Text size="sm" c="dimmed">
          {emptyText}
        </Text>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={ids} strategy={verticalListSortingStrategy}>
            <Stack gap={0}>
              {entries.map((entry) => (
                <EntryRow
                  key={entry.id}
                  entry={entry}
                  api={api}
                  editable={editable}
                  trailing={trailing}
                  menuItems={entryMenuItems}
                  removeLabel={removeLabel}
                  onChanged={refresh}
                />
              ))}
            </Stack>
          </SortableContext>
        </DndContext>
      )}
      {editable ? (
        <AddEntry
          api={api}
          entries={entries}
          onChanged={refresh}
          constraints={constraints}
          constraintsControl={constraintsControl}
        />
      ) : null}
    </Stack>
  )
}
