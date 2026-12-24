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
import {
  DoneIcon,
  PyramidIcon,
  ReviewSlotIcon,
  SortIcon,
  UndoIcon,
  UpNextIcon,
  ZenIcon,
} from '../icons'
import { trickLabel } from '../api/tricks'
import { fillReviewSlots, reviewQueries } from '../api/reviews'
import {
  addPlanEntry,
  deletePlanEntry,
  fetchUpNext,
  movePlanEntry,
  planQueries,
  putOnUpNext,
  setPlanEntryState,
  sortPlanEntries,
  updatePlanEntry,
} from '../api/plans'
import type { PlanEntry, Trick, TrickConstraints } from '../api/types'
import { entryProgress, entryShare, isLimit } from '../lib/bar'
import { emptySlots, entryMet, planScore } from '../lib/plan'
import { achievedColor, breachedColor, dueColor, limitColor, neutralColor } from '../colors'
import { ErrorText } from './ErrorAlert'
import { GateAlarm } from './GateAlarm'
import { CompletionProgress } from './CompletionProgress'
import { useUpNextPlan } from '../hooks/useUpNextPlan'
import { LogTrickButton } from './LogTrickButton'
import { PlanEntryList, type PlanEntryApi } from './PlanEntryList'
import { PyramidPanel } from './PyramidPanel'
import { PyramidSetupModal } from './PyramidSetupModal'
import { ZenMode } from './ZenMode'
import { useTranslation } from 'react-i18next'
import { failedText } from '../lib/translationText'

const planEntriesKey = (sessionId: string) => planQueries.entries(sessionId).queryKey

/**
 * Where the session stands against one entry's bar, as a bar alone: the
 * numbers are in its tooltip. Pressing it opens the entry's bar to change.
 */
function EntryGate({ entry, onEdit }: { entry: PlanEntry; onEdit?: () => void }) {
  const { t } = useTranslation()
  const label = entryProgress(entry, { compact: true })
  if (!entry.bar || label === null) return null
  const limit = isLimit(entry.bar)
  const share = entryShare(entry) ?? 0
  const met = entryMet(entry)
  return (
    <Tooltip
      label={
        limit
          ? t('plans.entries.entryProgressBudgetUsed', {
              entryProgress: entryProgress(entry),
            })
          : t('plans.entries.entryProgressTowardsBar', {
              entryProgress: entryProgress(entry),
            })
      }
    >
      <UnstyledButton
        w={72}
        // A finger-sized target around a thin bar.
        h={28}
        onClick={onEdit}
        disabled={!onEdit}
        aria-label={
          onEdit
            ? t('plans.entries.labelAgainstBarChange', { label })
            : t('plans.entries.labelAgainstBar', { label })
        }
        style={{ cursor: onEdit ? 'pointer' : 'default', display: 'flex', alignItems: 'center' }}
      >
        <Progress
          flex={1}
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
  const { t } = useTranslation()
  return (
    <Tooltip label={t('plans.entries.fullScreenTimer')}>
      <Button
        size="xs"
        variant="light"
        color={neutralColor}
        leftSection={<ZenIcon size={14} />}
        onClick={onClick}
      >
        {t('common.zenMode')}
      </Button>
    </Tooltip>
  )
}

/** Ticks an entry off by hand, or takes the tick back: for a note, or a trick done anyway. A trick with a bar is ticked by its logs. */
function EntryTickButton({ entry, sessionId }: { entry: PlanEntry; sessionId: string }) {
  const { t } = useTranslation()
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
      <Tooltip label={ticked ? t('plans.entries.notDoneAfter') : t('plans.entries.tickOff')}>
        <ActionIcon
          variant={ticked ? 'light' : 'subtle'}
          size="sm"
          color={ticked ? achievedColor : neutralColor}
          aria-label={ticked ? t('plans.entries.unTickEntry') : t('plans.entries.tickEntryOff')}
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
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const move = useMutation({
    mutationFn: async () => {
      const queue = await fetchUpNext()
      // This plan is the queue itself, before its plans have loaded to say so.
      if (queue.id === sessionId) return
      await putOnUpNext(queue, {
        kind: entry.kind,
        trickId: entry.trickId ?? undefined,
        note: entry.note ?? undefined,
        // Only a bar of its own travels; the trick's own is read again there.
        bar: entry.fromOverride && entry.bar ? entry.bar : undefined,
        alarm: entry.alarm || undefined,
        pyramid: entry.pyramid ?? undefined,
      })
      await deletePlanEntry(entry.id)
    },
    meta: { errorTitle: failedText('moveToUpNext', t('plans.entries.it')) },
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
      {move.isPending ? t('plans.moving') : t('plans.moveNext')}
    </Menu.Item>
  )
}

/**
 * A pyramid entry's mark beside its tick: in a running session it opens the
 * pyramid under the entry, in a plan it says the entry is one.
 */
function PyramidToggle({ open, onToggle }: { open: boolean; onToggle?: () => void }) {
  const { t } = useTranslation()
  const label = !onToggle
    ? t('plans.pyramid.isSet')
    : open
      ? t('plans.pyramid.closePanel')
      : t('plans.pyramid.openPanel')
  return (
    <Tooltip label={label}>
      <ActionIcon
        variant={open ? 'light' : 'subtle'}
        size="sm"
        color={neutralColor}
        aria-label={label}
        aria-expanded={onToggle ? open : undefined}
        onClick={onToggle}
        disabled={!onToggle}
      >
        <PyramidIcon size={14} />
      </ActionIcon>
    </Tooltip>
  )
}

/**
 * Fills the plan's review slots from the due queue. Asked for rather than
 * automatic: a plan that rewrote itself the moment it was opened would be
 * one the user could not trust.
 */
function FillReviewSlotsButton({ sessionId, slots }: { sessionId: string; slots: number }) {
  const { t } = useTranslation()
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
      <Tooltip label={t('plans.entries.takesTricksCome')}>
        <Button
          size="xs"
          variant="light"
          color={dueColor}
          leftSection={<ReviewSlotIcon size={14} />}
          onClick={() => fill.mutate()}
          loading={fill.isPending}
        >
          {t('plans.entries.fillCountReview', { count: slots })}
        </Button>
      </Tooltip>
      {filled !== null ? (
        <Text size="xs" c="dimmed">
          {t('plans.entries.filledCount', { count: filled })}
        </Text>
      ) : null}
    </Group>
  )
}

/** Lays the plan out as a session is practised: warm up first, and a prerequisite before what needs it. */
function SortPlanButton({ sessionId }: { sessionId: string }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const sort = useMutation({
    mutationFn: () => sortPlanEntries(sessionId),
    onSuccess: (entries) => queryClient.setQueryData(planEntriesKey(sessionId), entries),
  })
  return (
    <Tooltip label={t('plans.entries.orderTricksWarmup')} multiline w={280}>
      <Button
        size="xs"
        variant="subtle"
        color={neutralColor}
        leftSection={<SortIcon size={14} />}
        onClick={() => sort.mutate()}
        loading={sort.isPending}
      >
        {t('plans.entries.warmFirst')}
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
  const { t } = useTranslation()
  const { met, total, share, relative } = planScore(entries)
  if (total === 0) return null
  return (
    <Group gap="xs" wrap="nowrap" maw={260} flex={1}>
      <div style={{ flex: 1 }}>
        <CompletionProgress
          total={share}
          relative={relative}
          size="sm"
          withLabel={false}
          counting="entry"
        />
      </div>
      <Text size="xs" c="dimmed">
        {t('plans.entries.metTotal', { met, total })}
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
  /**
   * Whether the entries' progress is read: false for a plan that has not started, which has no
   * logs (the server sends 0 for every barred entry, which would draw an empty bar in place
   * of the bar's badge). A running or an ended session reads it.
   */
  withProgress?: boolean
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
  withProgress = true,
  constraints,
  constraintsControl,
  onLogTrick,
}: PlanEntriesProps) {
  const { t } = useTranslation()
  const queryKey = planEntriesKey(sessionId)
  const entriesQuery = useQuery(planQueries.entries(sessionId))
  // The queue's own entries have nowhere further to go.
  const isUpNext = useUpNextPlan()?.id === sessionId
  const entries = entriesQuery.data ?? []
  const rows = withProgress ? entries : entries.map((e) => ({ ...e, achieved: null }))
  const slots = emptySlots(entries)
  const [zen, setZen] = useState(false)
  // The entry whose pyramid is being set up, and the one being practised.
  const [pyramidSetup, setPyramidSetup] = useState<PlanEntry | null>(null)
  const [openPyramid, setOpenPyramid] = useState<string | null>(null)

  const api: PlanEntryApi<PlanEntry> = {
    add: (input) => addPlanEntry(sessionId, input),
    update: updatePlanEntry,
    move: movePlanEntry,
    remove: deletePlanEntry,
  }

  const trailing = (
    entry: PlanEntry,
    { editBar, trick }: { editBar: () => void; trick?: Trick },
  ) => {
    const name = trick ? trickLabel(trick) : 'this entry'
    return (
      <Group gap={4} wrap="nowrap">
        <EntryGate entry={entry} onEdit={editable ? editBar : undefined} />
        {entry.alarm && entry.ringsAt !== null ? (
          <GateAlarm seconds={entry.remaining ?? entry.ringsAt} label={name} />
        ) : null}
        {entry.pyramid && entry.trickId ? (
          <PyramidToggle
            open={live && openPyramid === entry.id}
            onToggle={
              live
                ? () => setOpenPyramid(openPyramid === entry.id ? null : entry.id)
                : editable
                  ? () => setPyramidSetup(entry)
                  : undefined
            }
          />
        ) : null}
        {/* While the pyramid is open its own buttons log the trick. */}
        {live && onLogTrick && entry.trickId && openPyramid !== entry.id ? (
          <LogTrickButton trickName={name} onLog={() => onLogTrick?.(entry.trickId!)} />
        ) : null}
        {live ? <EntryTickButton entry={entry} sessionId={sessionId} /> : null}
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
        entryMenuItems={(entry, done) => (
          <>
            {entry.kind === 'trick' ? (
              <Menu.Item
                leftSection={<PyramidIcon size={14} />}
                onClick={() => setPyramidSetup(entry)}
              >
                {entry.pyramid ? t('plans.pyramid.change') : t('plans.pyramid.setUp')}
              </Menu.Item>
            ) : null}
            {isUpNext ? null : <MoveToUpNextItem entry={entry} sessionId={sessionId} done={done} />}
          </>
        )}
        below={(entry) =>
          live && openPyramid === entry.id && entry.pyramid && entry.trick ? (
            <PyramidPanel entry={entry} trick={entry.trick} sessionId={sessionId} />
          ) : null
        }
        editable={editable}
        constraints={constraints}
        constraintsControl={constraintsControl}
        emptyText={t('plans.entries.nothingPlannedYet')}
      />
      <Group gap="xs">
        {live && entries.some((e) => e.trickId) ? <ZenButton onClick={() => setZen(true)} /> : null}
        {slots > 0 ? <FillReviewSlotsButton sessionId={sessionId} slots={slots} /> : null}
        {editable && entries.filter((e) => e.trickId).length > 1 ? (
          <SortPlanButton sessionId={sessionId} />
        ) : null}
      </Group>
      {live ? <ZenMode sessionId={sessionId} opened={zen} onClose={() => setZen(false)} /> : null}
      {pyramidSetup ? (
        <PyramidSetupModal
          entry={pyramidSetup}
          sessionId={sessionId}
          onClose={() => setPyramidSetup(null)}
        />
      ) : null}
    </Stack>
  )
}
