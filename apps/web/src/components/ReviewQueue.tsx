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
import { useTranslation } from 'react-i18next'

/** Longer trick names are cut short so the rows line up, as in the staleness suggestions. */
const NAME_LENGTH = 25

/** How many due tricks are loaded at once: enough that "show all" needs no second request. */
const FETCHED = 20

/** How the scheduler currently rates a trick: its interval, and the lapses behind it. */
function ScheduleNote({ due }: { due: DueTrick }) {
  const { t } = useTranslation()
  return (
    <Group gap={6} wrap="nowrap">
      {due.intervalDays !== null ? (
        <Tooltip
          label={
            due.ease !== null
              ? t(
                  'ui.theIntervalTheLastGradeProducedEase',
                  'The interval the last grade produced, ease {{ease}}',
                  { ease: due.ease.toFixed(2) },
                )
              : t('ui.theIntervalTheLastGradeProduced', 'The interval the last grade produced')
          }
        >
          <Text size="xs" c="dimmed">
            {due.intervalDays}d
          </Text>
        </Tooltip>
      ) : (
        <Tooltip
          label={t(
            'ui.snoozedRatherThanGradedADueDateWithNo',
            'Snoozed rather than graded: a due date with no interval behind it yet',
          )}
        >
          <Text size="xs" c="dimmed">
            {t('shared.new', 'new')}
          </Text>
        </Tooltip>
      )}
      {due.lapses > 0 ? (
        <StatusMark
          color={overdueColor}
          tooltip={t('shared.failedCountTimes', {
            defaultValue_one: 'Failed {{count}} time',
            defaultValue_other: 'Failed {{count}} times',
            count: due.lapses,
          })}
        >
          {due.lapses}x
        </StatusMark>
      ) : null}
    </Group>
  )
}

/** Says a suggestion list keeps to the running session's training constraints. */
export function ConstrainedNote() {
  const { t } = useTranslation()
  return (
    <StatusMark
      icon={FilterIcon}
      tooltip={t(
        'ui.onlyTricksThatKeepToThisSessions',
        "Only tricks that keep to this session's constraints",
      )}
    >
      {t('ui.constrained', 'Constrained')}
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
  const { t } = useTranslation()
  const name = trickLabel(due.trick)
  const short = truncate(name, NAME_LENGTH)
  const snooze = useMutation({ mutationFn: () => snoozeTrick(due.trick.id), onSuccess: onSnoozed })

  return (
    <Group gap="xs" wrap="nowrap" align="center">
      <Group gap={6} wrap="nowrap" flex={1} miw={0}>
        <Tooltip
          label={t('ui.nameDueRelativeTime', '{{name}}: due {{relativeTime}}', {
            name,
            relativeTime: relativeTime(due.dueAt),
          })}
        >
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
      <Tooltip label={t('ui.snoozePushItsNextReviewOut', 'Snooze: push its next review out')}>
        <ActionIcon
          color={neutralColor}
          aria-label={t('shared.snoozeName', 'Snooze {{name}}', { name })}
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
  const { t } = useTranslation()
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
          {t('ui.dueForReview', 'Due for review')}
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
          {showAll
            ? t('shared.showFewer', 'Show fewer')
            : t('ui.showAllLength', 'Show all {{length}}', { length: due.length })}
        </Button>
      ) : null}
    </Stack>
  )
}
