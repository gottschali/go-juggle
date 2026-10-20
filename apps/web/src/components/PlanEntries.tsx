import {
  ActionIcon,
  Badge,
  Button,
  Group,
  Loader,
  Popover,
  Progress,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { CatchesIcon, DoneIcon, ReviewSlotIcon, SkipIcon, SortIcon, UndoIcon } from '../icons'
import { errorMessage } from '../api/auth'
import {
  addPlanEntry,
  deletePlanEntry,
  fetchPlanEntries,
  movePlanEntry,
  setPlanEntryState,
  sortPlanEntries,
  updatePlanEntry,
} from '../api/plans'
import { fillReviewSlots } from '../api/reviews'
import { fetchReadableTricks, trickLabel } from '../api/tricks'
import type { PlanEntry } from '../api/types'
import { entryProgress, entryShare, isLimit } from '../lib/bar'
import { emptySlots, entryMet, planScore } from '../lib/plan'
import {
  achievedColor,
  breachedColor,
  dangerColor,
  dueColor,
  limitColor,
  neutralColor,
} from '../colors'
import { GateAlarm } from './GateAlarm'
import { LogPracticeForm } from './LogPracticeForm'
import { PlanEntryList, type PlanEntryApi } from './PlanEntryList'

const planEntriesKey = (sessionId: string) => ['plan-entries', sessionId] as const

/** Where the session stands against one entry's bar. */
function EntryGate({ entry }: { entry: PlanEntry }) {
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
      <Stack gap={2} w={96} aria-label="Progress against the bar">
        <Text
          size="xs"
          c={entry.breached ? breachedColor : met ? achievedColor : 'dimmed'}
          ta="right"
        >
          {label}
        </Text>
        <Progress
          value={share * 100}
          size="xs"
          color={
            entry.breached ? breachedColor : limit ? limitColor : met ? achievedColor : undefined
          }
        />
      </Stack>
    </Tooltip>
  )
}

/** Logs an attempt against the entry's trick, without leaving the plan. */
function EntryLogButton({
  entry,
  sessionId,
  trickName,
}: {
  entry: PlanEntry
  sessionId: string
  trickName: string
}) {
  const [opened, setOpened] = useState(false)
  const tricksQuery = useQuery({ queryKey: ['tricks-readable'], queryFn: fetchReadableTricks })
  const trick = tricksQuery.data?.find((t) => t.id === entry.trickId)
  return (
    <Popover
      opened={opened}
      onChange={setOpened}
      position="bottom-end"
      withArrow
      shadow="md"
      trapFocus
    >
      <Popover.Target>
        <Tooltip label={`Log ${trickName}`}>
          <ActionIcon
            variant="subtle"
            size="sm"
            aria-label={`Log ${trickName}`}
            onClick={() => setOpened((o) => !o)}
          >
            <CatchesIcon size={14} />
          </ActionIcon>
        </Tooltip>
      </Popover.Target>
      <Popover.Dropdown>
        <LogPracticeForm
          trickId={entry.trickId!}
          siteswap={trick?.siteswap ?? null}
          sessionId={sessionId}
          onLogged={() => setOpened(false)}
        />
      </Popover.Dropdown>
    </Popover>
  )
}

/** Ticks an entry off by hand, or sets it aside. A trick entry usually needs neither: its bar reads the logs. */
function EntryStateButtons({ entry, sessionId }: { entry: PlanEntry; sessionId: string }) {
  const queryClient = useQueryClient()
  const [error, setError] = useState<string | null>(null)
  const state = useMutation({
    mutationFn: (next: { completedAt: string | null; skippedAt: string | null }) =>
      setPlanEntryState(entry.id, next),
    onSuccess: () => {
      setError(null)
      queryClient.invalidateQueries({ queryKey: planEntriesKey(sessionId) })
    },
    onError: async (err) => setError(await errorMessage(err)),
  })
  const now = () => new Date().toISOString()
  const ticked = entry.completedAt !== null
  const skipped = entry.skippedAt !== null

  return (
    <Group gap={0} wrap="nowrap">
      {error ? (
        <Text size="xs" c={dangerColor}>
          {error}
        </Text>
      ) : null}
      <Tooltip label={ticked ? 'Not done after all' : 'Tick off'}>
        <ActionIcon
          variant={ticked ? 'light' : 'subtle'}
          size="sm"
          color={ticked ? achievedColor : neutralColor}
          aria-label={ticked ? 'Un-tick this entry' : 'Tick this entry off'}
          onClick={() => state.mutate({ completedAt: ticked ? null : now(), skippedAt: null })}
          loading={state.isPending}
        >
          {ticked ? <UndoIcon size={14} /> : <DoneIcon size={14} />}
        </ActionIcon>
      </Tooltip>
      <Tooltip label={skipped ? 'Put it back' : 'Set aside for today'}>
        <ActionIcon
          variant={skipped ? 'light' : 'subtle'}
          size="sm"
          color={neutralColor}
          aria-label={skipped ? 'Un-skip this entry' : 'Skip this entry'}
          onClick={() => state.mutate({ completedAt: null, skippedAt: skipped ? null : now() })}
        >
          <SkipIcon size={14} />
        </ActionIcon>
      </Tooltip>
    </Group>
  )
}

/**
 * Fills the plan's review slots from the due queue. Asked for rather than
 * automatic: a plan that rewrote itself the moment it was opened would be
 * one the user could not trust (docs/adr/0002).
 */
function FillReviewSlotsButton({ sessionId, slots }: { sessionId: string; slots: number }) {
  const queryClient = useQueryClient()
  const [filled, setFilled] = useState<number | null>(null)
  const fill = useMutation({
    mutationFn: () => fillReviewSlots(sessionId),
    onSuccess: (entries) => {
      setFilled(entries.length)
      queryClient.invalidateQueries({ queryKey: planEntriesKey(sessionId) })
      queryClient.invalidateQueries({ queryKey: ['reviews-due'] })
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

/** How much of the plan has been achieved, recomputed on every read rather than stored. */
export function PlanScore({ entries }: { entries: PlanEntry[] }) {
  const { met, total, share } = planScore(entries)
  if (total === 0) return null
  return (
    <Group gap="xs" wrap="nowrap" maw={260} flex={1}>
      <Progress
        value={share * 100}
        size="sm"
        color={achievedColor}
        flex={1}
        aria-label="Plan progress"
      />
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
  /** Offer the tick/skip buttons and a quick log per trick: for a session being practised. */
  live?: boolean
}

/**
 * A session's plan: its entries in order, each with the bar it is held to
 * and where the session stands against it. The same block serves a plan
 * that has not started and the session it becomes, because a plan is a
 * session without a start (docs/adr/0002).
 */
export function PlanEntries({ sessionId, editable = true, live = false }: PlanEntriesProps) {
  const queryKey = planEntriesKey(sessionId)
  const entriesQuery = useQuery({ queryKey, queryFn: () => fetchPlanEntries(sessionId) })
  const tricksQuery = useQuery({ queryKey: ['tricks-readable'], queryFn: fetchReadableTricks })
  const entries = entriesQuery.data ?? []
  const slots = emptySlots(entries)

  const api: PlanEntryApi<PlanEntry> = {
    add: (input) => addPlanEntry(sessionId, input),
    update: updatePlanEntry,
    move: movePlanEntry,
    remove: deletePlanEntry,
  }

  const trailing = (entry: PlanEntry) => {
    const trick = tricksQuery.data?.find((t) => t.id === entry.trickId)
    const name = trick ? trickLabel(trick) : 'this entry'
    return (
      <Group gap={4} wrap="nowrap">
        {entry.skippedAt ? (
          <Badge size="sm" variant="light" color={neutralColor}>
            Set aside
          </Badge>
        ) : null}
        <EntryGate entry={entry} />
        {entry.alarm && entry.ringsAt !== null ? (
          <GateAlarm seconds={entry.remaining ?? entry.ringsAt} label={name} />
        ) : null}
        {live && entry.trickId ? (
          <EntryLogButton entry={entry} sessionId={sessionId} trickName={name} />
        ) : null}
        {live ? <EntryStateButtons entry={entry} sessionId={sessionId} /> : null}
      </Group>
    )
  }

  if (entriesQuery.isLoading) return <Loader size="sm" />

  return (
    <Stack gap="xs">
      {entries.length > 0 ? <PlanScore entries={entries} /> : null}
      <PlanEntryList
        entries={entries}
        queryKey={queryKey}
        api={api}
        trailing={trailing}
        editable={editable}
        emptyText="Nothing planned yet. Add the tricks you mean to practise, in the order you mean to."
      />
      <Group gap="xs">
        {slots > 0 ? <FillReviewSlotsButton sessionId={sessionId} slots={slots} /> : null}
        {editable && entries.filter((e) => e.trickId).length > 1 ? (
          <SortPlanButton sessionId={sessionId} />
        ) : null}
      </Group>
    </Stack>
  )
}
