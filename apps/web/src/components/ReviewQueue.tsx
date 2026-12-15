import { ActionIcon, Anchor, Badge, Button, Group, Stack, Text, Tooltip } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useConstrainedSessionId } from '../context/activeSession'
import { FilterIcon, SnoozeIcon } from '../icons'
import { snoozeTrick } from '../api/practice'
import { trickLabel, trickQueries } from '../api/tricks'
import { reviewQueries } from '../api/reviews'
import type { DueTrick } from '../api/types'
import { relativeTime } from '../lib/relativeTime'
import { trickHref } from '../lib/routes'
import { truncate } from '../lib/text'
import { dueColor, neutralColor, overdueColor } from '../colors'
import { AddToUpNextButton } from './AddToUpNextButton'
import { LogTrickButton } from './LogTrickButton'
import { StatusMark } from './StatusMark'

/** Longer trick names are cut short so the rows line up, as in the staleness suggestions. */
const NAME_LENGTH = 25

/** How many due tricks are loaded at once: enough that "show all" needs no second request. */
const FETCHED = 20

/** How the scheduler currently rates a trick: its interval, and the lapses behind it. */
function ScheduleNote({ due }: { due: DueTrick }) {
  return (
    <Group gap={6} wrap="nowrap">
      {due.intervalDays !== null ? (
        <Tooltip
          label={`The interval the last grade produced${due.ease !== null ? `, ease ${due.ease.toFixed(2)}` : ''}`}
        >
          <Text size="xs" c="dimmed">
            {due.intervalDays}d
          </Text>
        </Tooltip>
      ) : (
        <Tooltip label="Snoozed rather than graded: a due date with no interval behind it yet">
          <Text size="xs" c="dimmed">
            new
          </Text>
        </Tooltip>
      )}
      {due.lapses > 0 ? (
        <StatusMark
          color={overdueColor}
          tooltip={`Failed ${due.lapses} ${due.lapses === 1 ? 'time' : 'times'}`}
        >
          {due.lapses}x
        </StatusMark>
      ) : null}
    </Group>
  )
}

/** Says a suggestion list keeps to the running session's training constraints. */
export function ConstrainedNote() {
  return (
    <StatusMark icon={FilterIcon} tooltip="Only tricks that keep to this session's constraints">
      Constrained
    </StatusMark>
  )
}

function DueRow({
  due,
  onSnoozed,
  onLog,
}: {
  due: DueTrick
  onSnoozed: () => void
  onLog?: (trickId: string) => void
}) {
  const name = trickLabel(due.trick)
  const short = truncate(name, NAME_LENGTH)
  const snooze = useMutation({ mutationFn: () => snoozeTrick(due.trick.id), onSuccess: onSnoozed })

  return (
    <Group gap="xs" wrap="nowrap" align="center">
      <Group gap={6} wrap="nowrap" flex={1} miw={0}>
        <Tooltip label={`${name}: due ${relativeTime(due.dueAt)}`}>
          <Anchor component={Link} to={trickHref(due.trick.id)} size="sm" truncate>
            {short}
          </Anchor>
        </Tooltip>
        <ScheduleNote due={due} />
      </Group>
      {onLog ? (
        <LogTrickButton size="md" trickName={name} onLog={() => onLog(due.trick.id)} />
      ) : null}
      <AddToUpNextButton trickId={due.trick.id} trickName={name} compact />
      <Tooltip label="Snooze: push its next review out">
        <ActionIcon
          color={neutralColor}
          aria-label={`Snooze ${name}`}
          onClick={() => snooze.mutate()}
          loading={snooze.isPending}
        >
          <SnoozeIcon size={16} />
        </ActionIcon>
      </Tooltip>
    </Group>
  )
}

/**
 * The review queue (#84): the tricks whose schedule has come due,
 * soonest first. Tricks that have never been graded have no schedule to
 * be due on and appear under "Haven't practiced in a while" instead, the
 * staleness tier of the same list.
 */
export function ReviewQueue({
  limit = 5,
  onLog,
}: {
  limit?: number
  /** Asked to log a trick: the page picks it in its log form. Without it the rows have no log button. */
  onLog?: (trickId: string) => void
}) {
  const queryClient = useQueryClient()
  const [showAll, setShowAll] = useState(false)
  const constrainedBy = useConstrainedSessionId()
  const query = useQuery(reviewQueries.due(FETCHED, constrainedBy))
  const due = query.data ?? []
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: reviewQueries.all() })
    queryClient.invalidateQueries({ queryKey: trickQueries.allLeastRecent() })
  }
  if (due.length === 0) return null
  const shown = showAll ? due : due.slice(0, limit)

  return (
    <Stack gap={4}>
      <Group gap={4}>
        <Text size="sm" fw={500}>
          Due for review
        </Text>
        <Badge size="xs" color={dueColor}>
          {due.length}
        </Badge>
        {constrainedBy ? <ConstrainedNote /> : null}
      </Group>
      <Stack gap={6} maw={640}>
        {shown.map((d) => (
          <DueRow key={d.trick.id} due={d} onSnoozed={refresh} onLog={onLog} />
        ))}
      </Stack>
      {due.length > limit ? (
        <Button
          size="compact-xs"
          variant="subtle"
          onClick={() => setShowAll((s) => !s)}
          w="fit-content"
        >
          {showAll ? 'Show fewer' : `Show all ${due.length}`}
        </Button>
      ) : null}
    </Stack>
  )
}
