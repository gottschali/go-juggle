import {
  ActionIcon,
  Button,
  Group,
  Loader,
  Menu,
  Progress,
  Stack,
  Text,
  Tooltip,
  UnstyledButton,
} from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { DoneIcon, ReviewSlotIcon, SortIcon, UndoIcon, UpNextIcon, ZenIcon } from '../icons'
import { trickLabel, trickQueries } from '../api/tricks'
import { fillReviewSlots, reviewQueries } from '../api/reviews'
import {
  addPlanEntry,
  deletePlanEntry,
  fetchPlanEntries,
  fetchUpNext,
  movePlanEntry,
  planQueries,
  setPlanEntryState,
  sortPlanEntries,
  updatePlanEntry,
} from '../api/plans'
import type { PlanEntry, TrickConstraints } from '../api/types'
import { entryProgress, entryShare, isLimit } from '../lib/bar'
import { emptySlots, entryMet, planScore } from '../lib/plan'
import {
  achievedColor,
  breachedColor,
  dueColor,
  limitColor,
  neutralColor,
  partialColor,
} from '../colors'
import { ErrorText } from './ErrorAlert'
import { GateAlarm } from './GateAlarm'
import { LogTrickButton } from './LogTrickButton'
import { PlanEntryList, type PlanEntryApi } from './PlanEntryList'
import { uuidv7 } from '../lib/uuid'
import { ZenMode } from './ZenMode'

const planEntriesKey = (sessionId: string) => planQueries.entries(sessionId).queryKey

/**
 * Where the session stands against one entry's bar, as a bar alone: the
 * numbers are in its tooltip. Pressing it opens the entry's bar to change.
 */
function EntryGate({ entry, onEdit }: { entry: PlanEntry; onEdit?: () => void }) {
  const label = entryProgress(entry, { compact: true })
  if (!entry.bar || label === null) return null
  const limit = isLimit(entry.bar)
  const share = entryShare(entry) ?? 0
  const met = entryMet(entry)
  return (
    <Tooltip
      label={
        limit
          ? `${entryProgress(entry)} of the budget used`
          : `${entryProgress(entry)} towards the bar`
      }
    >
      <UnstyledButton
        w={72}
        py={6}
        onClick={onEdit}
        disabled={!onEdit}
        aria-label={`${label} against the bar${onEdit ? ': change the bar' : ''}`}
        style={{ cursor: onEdit ? 'pointer' : 'default' }}
      >
        <Progress
          value={share * 100}
          size="xs"
          color={
            entry.breached ? breachedColor : limit ? limitColor : met ? achievedColor : undefined
          }
        />
      </UnstyledButton>
    </Tooltip>
  )
}

/** Opens the full-screen timer, for logging run after run. */
function ZenButton({ onClick }: { onClick: () => void }) {
  return (
    <Tooltip label="A full-screen timer for logging run after run, with the screen kept on">
      <Button
        size="xs"
        variant="light"
        color={neutralColor}
        leftSection={<ZenIcon size={14} />}
        onClick={onClick}
      >
        Zen mode
      </Button>
    </Tooltip>
  )
}

/** Ticks an entry off by hand. A trick entry usually needs it no more than a bar: its logs read the same. */
function EntryStateButtons({ entry, sessionId }: { entry: PlanEntry; sessionId: string }) {
  const queryClient = useQueryClient()
  const state = useMutation({
    mutationFn: (next: { completedAt: string | null }) => setPlanEntryState(entry.id, next),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: planEntriesKey(sessionId) })
    },
    meta: { showsError: true },
  })
  const now = () => new Date().toISOString()
  const ticked = entry.completedAt !== null

  return (
    <Group gap={0} wrap="nowrap">
      <ErrorText error={state.error} />
      <Tooltip label={ticked ? 'Not done after all' : 'Tick off'}>
        <ActionIcon
          variant={ticked ? 'light' : 'subtle'}
          size="sm"
          color={ticked ? achievedColor : neutralColor}
          aria-label={ticked ? 'Un-tick this entry' : 'Tick this entry off'}
          onClick={() => state.mutate({ completedAt: ticked ? null : now() })}
          loading={state.isPending}
        >
          {ticked ? <UndoIcon size={14} /> : <DoneIcon size={14} />}
        </ActionIcon>
      </Tooltip>
    </Group>
  )
}

/**
 * An entry's dots-menu item that moves it to the "Up next" queue, to be
 * practised in a later session, in place of setting it aside for today. A
 * trick the queue already names is not added twice; the entry leaves this
 * plan either way.
 */
function MoveToUpNextItem({
  entry,
  sessionId,
  done,
}: {
  entry: PlanEntry
  sessionId: string
  done: () => void
}) {
  const queryClient = useQueryClient()
  const move = useMutation({
    mutationFn: async () => {
      const queue = await fetchUpNext()
      // This plan is the queue itself, before its plans have loaded to say so.
      if (queue.id === sessionId) return
      const queued = await fetchPlanEntries(queue.id)
      const already =
        entry.trickId !== null &&
        queued.some((e) => e.kind === 'trick' && e.trickId === entry.trickId)
      if (!already) {
        await addPlanEntry(queue.id, {
          id: uuidv7(),
          kind: entry.kind,
          trickId: entry.trickId ?? undefined,
          note: entry.note ?? undefined,
          // Only a bar of its own travels; the trick's own is read again there.
          bar: entry.fromOverride && entry.bar ? entry.bar : undefined,
          alarm: entry.alarm || undefined,
        })
      }
      await deletePlanEntry(entry.id)
    },
    meta: { errorTitle: 'Could not move it to Up next' },
    // Settled, not succeeded: a move that added to the queue but could not
    // remove the entry leaves both plans changed.
    onSettled: () => queryClient.invalidateQueries({ queryKey: planQueries.all() }),
    onSuccess: done,
  })
  return (
    <Menu.Item
      leftSection={<UpNextIcon size={14} />}
      // Held open while it runs, so a second press cannot start a second move.
      closeMenuOnClick={false}
      disabled={move.isPending}
      onClick={() => move.mutate()}
    >
      {move.isPending ? 'Moving...' : 'Move to Up next'}
    </Menu.Item>
  )
}

/**
 * Fills the plan's review slots from the due queue. Asked for rather than
 * automatic: a plan that rewrote itself the moment it was opened would be
 * one the user could not trust.
 */
function FillReviewSlotsButton({ sessionId, slots }: { sessionId: string; slots: number }) {
  const queryClient = useQueryClient()
  const [filled, setFilled] = useState<number | null>(null)
  const fill = useMutation({
    mutationFn: () => fillReviewSlots(sessionId),
    onSuccess: (entries) => {
      setFilled(entries.length)
      queryClient.invalidateQueries({ queryKey: planEntriesKey(sessionId) })
      queryClient.invalidateQueries({ queryKey: reviewQueries.all() })
    },
  })
  return (
    <Group gap="xs">
      <Tooltip label="Takes the tricks that have come due, then the ones waiting in Up next, skipping any the plan already names">
        <Button
          size="xs"
          variant="light"
          color={dueColor}
          leftSection={<ReviewSlotIcon size={14} />}
          onClick={() => fill.mutate()}
          loading={fill.isPending}
        >
          Fill {slots} review {slots === 1 ? 'slot' : 'slots'}
        </Button>
      </Tooltip>
      {filled !== null ? (
        <Text size="xs" c="dimmed">
          {filled === 0
            ? 'Nothing is due and nothing is queued: the slots are still open.'
            : `Filled ${filled}.`}
        </Text>
      ) : null}
    </Group>
  )
}

/** Lays the plan out as a session is practised: warm up first, and a prerequisite before what needs it. */
function SortPlanButton({ sessionId }: { sessionId: string }) {
  const queryClient = useQueryClient()
  const sort = useMutation({
    mutationFn: () => sortPlanEntries(sessionId),
    onSuccess: (entries) => queryClient.setQueryData(planEntriesKey(sessionId), entries),
  })
  return (
    <Tooltip
      label="Order the tricks for a warmup: a prerequisite before the trick that needs it, otherwise the fewest props first. Notes stay where they are."
      multiline
      w={280}
    >
      <Button
        size="xs"
        variant="subtle"
        color={neutralColor}
        leftSection={<SortIcon size={14} />}
        onClick={() => sort.mutate()}
        loading={sort.isPending}
      >
        Warm up first
      </Button>
    </Tooltip>
  )
}

/**
 * How much of the plan has been achieved, recomputed on every read rather
 * than stored: the solid part is the entries met, the lighter part on top
 * how far the open ones have got, as a list's goal completion shows.
 */
export function PlanScore({ entries }: { entries: PlanEntry[] }) {
  const { met, total, share, relative } = planScore(entries)
  if (total === 0) return null
  const pct = (f: number) => Math.round(f * 100)
  return (
    <Group gap="xs" wrap="nowrap" maw={260} flex={1}>
      <Progress.Root size="sm" flex={1}>
        <Tooltip label={`${met} of ${total} entries met`}>
          <Progress.Section value={share * 100} color={achievedColor} aria-label="Plan progress" />
        </Tooltip>
        <Tooltip label={`${pct(relative)}% of the way, counting progress on open entries`}>
          <Progress.Section
            value={Math.max(0, relative - share) * 100}
            color={partialColor}
            aria-label="Progress on open entries"
          />
        </Tooltip>
      </Progress.Root>
      <Text size="xs" c="dimmed">
        {met} of {total}
      </Text>
    </Group>
  )
}

interface PlanEntriesProps {
  /** The session the plan belongs to, planned or running: a plan keeps its id when it starts. */
  sessionId: string
  /** Whether entries can be added, reordered, re-barred and dropped. */
  editable?: boolean
  /** Offer the tick button and a quick log per trick: for a session being practised. */
  live?: boolean
  /** The session's training constraints, which the trick picker puts first. */
  constraints?: TrickConstraints
  /** The constraints button, among the add actions. */
  constraintsControl?: ReactNode
  /** Asked to log a trick: the page picks it in its log form. Without it a live plan has no log buttons. */
  onLogTrick?: (trickId: string) => void
}

/**
 * A session's plan: its entries in order, each with the bar it is held to
 * and where the session stands against it. The same block serves a plan
 * that has not started and the session it becomes, because a plan is a
 * session without a start.
 */
export function PlanEntries({
  sessionId,
  editable = true,
  live = false,
  constraints,
  constraintsControl,
  onLogTrick,
}: PlanEntriesProps) {
  const queryKey = planEntriesKey(sessionId)
  const entriesQuery = useQuery(planQueries.entries(sessionId))
  const tricksQuery = useQuery(trickQueries.readable())
  const plansQuery = useQuery(planQueries.list())
  // The queue is the undated plan; its entries have nowhere further to go.
  const isUpNext = plansQuery.data?.find((p) => p.scheduledFor === null)?.id === sessionId
  const entries = entriesQuery.data ?? []
  // Only a plan being practised reads progress against its bars; the server sends 0
  // for every barred entry, which would draw an empty bar in place of the bar's badge.
  const rows = live ? entries : entries.map((e) => ({ ...e, achieved: null }))
  const slots = emptySlots(entries)
  const [zen, setZen] = useState(false)

  const api: PlanEntryApi<PlanEntry> = {
    add: (input) => addPlanEntry(sessionId, input),
    update: updatePlanEntry,
    move: movePlanEntry,
    remove: deletePlanEntry,
  }

  const trailing = (entry: PlanEntry, { editBar }: { editBar: () => void }) => {
    const trick = tricksQuery.data?.find((t) => t.id === entry.trickId)
    const name = trick ? trickLabel(trick) : 'this entry'
    return (
      <Group gap={4} wrap="nowrap">
        <EntryGate entry={entry} onEdit={editable ? editBar : undefined} />
        {entry.alarm && entry.ringsAt !== null ? (
          <GateAlarm seconds={entry.remaining ?? entry.ringsAt} label={name} />
        ) : null}
        {live && onLogTrick && entry.trickId ? (
          <LogTrickButton trickName={name} onLog={() => onLogTrick?.(entry.trickId!)} />
        ) : null}
        {live ? <EntryStateButtons entry={entry} sessionId={sessionId} /> : null}
      </Group>
    )
  }

  if (entriesQuery.isLoading) return <Loader />

  return (
    <Stack gap="xs">
      {entries.length > 0 ? <PlanScore entries={entries} /> : null}
      <PlanEntryList
        entries={rows}
        queryKey={queryKey}
        api={api}
        trailing={trailing}
        entryMenuItems={
          isUpNext ? undefined : (entry, done) => (
                <MoveToUpNextItem entry={entry} sessionId={sessionId} done={done} />
              )
        }
        editable={editable}
        constraints={constraints}
        constraintsControl={constraintsControl}
        emptyText="Nothing planned yet. Add the tricks you mean to practise, in the order you mean to."
      />
      <Group gap="xs">
        {live && entries.some((e) => e.trickId) ? <ZenButton onClick={() => setZen(true)} /> : null}
        {slots > 0 ? <FillReviewSlotsButton sessionId={sessionId} slots={slots} /> : null}
        {editable && entries.filter((e) => e.trickId).length > 1 ? (
          <SortPlanButton sessionId={sessionId} />
        ) : null}
      </Group>
      {live ? (
        <ZenMode
          sessionId={sessionId}
          opened={zen}
          onClose={() => setZen(false)}
        />
      ) : null}
    </Stack>
  )
}
