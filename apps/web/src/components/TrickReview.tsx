import { lowercaseFirst } from '../lib/translationText'
import {
  Alert,
  Anchor,
  Button,
  Collapse,
  Group,
  Loader,
  Paper,
  Stack,
  Switch,
  Table,
  Text,
  Tooltip,
  UnstyledButton,
} from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  BarIcon,
  ExcludeIcon,
  MoveDownIcon,
  MoveUpIcon,
  ReviewIcon,
  DueIcon,
  SnoozeIcon,
} from '../icons'
import { ErrorText } from './ErrorAlert'
import { StatusMark } from './StatusMark'
import { latestError } from '../lib/notify'
import { criterionQueries, deleteTrickCriterion, setTrickCriterion } from '../api/criteria'
import { snoozeTrick } from '../api/practice'
import { planQueries } from '../api/plans'
import { trickQueries } from '../api/tricks'
import { gradeTrick, reviewQueries, setReviewOptedOut } from '../api/reviews'
import type { Bar, Review, ReviewEvent, ReviewGrade, Trick } from '../api/types'
import { barPresets } from '../lib/bar'
import { formatMetricValue } from '../lib/duration'
import { relativeTime } from '../lib/relativeTime'
import { sessionHref } from '../lib/routes'
import { uuidv7 } from '../lib/uuid'
import { dangerColor, dueColor, neutralColor, overdueColor, reviewGradeColors } from '../colors'
import { BarMark, BarEditor } from './BarEditor'
import { HelpLink } from './HelpLink'
import { errorMessage } from '../api/auth'
import { useTranslation } from 'react-i18next'
import { entityName } from '../lib/entityName'

const grades: ReviewGrade[] = ['fail', 'hard', 'good', 'easy']

const gradeLabel: Record<ReviewGrade, string> = {
  fail: 'Fail',
  hard: 'Hard',
  good: 'Good',
  easy: 'Easy',
}

const when = (iso: string) =>
  new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })

/**
 * The trick's baseline bar: what counts as having practised it. It
 * decides a plan entry's doneness when the entry carries no bar of its
 * own, and it is always the one the review grade is read against, so an
 * easy warmup override cannot stretch the intervals.
 */
function CriterionSection({ trick }: { trick: Trick }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const criterionQuery = useQuery(criterionQueries.forTrick(trick.id))
  const criterion = criterionQuery.data ?? null
  const suggestionQuery = useQuery({
    ...criterionQueries.suggestion(trick.id),
    enabled: criterionQuery.isSuccess && criterion === null,
  })
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: criterionQueries.all() })
    queryClient.invalidateQueries({ queryKey: planQueries.all() })
  }
  const save = useMutation({
    // The id is only used when the bar is new, and a client-minted id has
    // to be a v7, so a fresh one is sent every time.
    mutationFn: (bar: Bar) => setTrickCriterion(trick.id, uuidv7(), bar),
    onSuccess: () => {
      refresh()
    },
    meta: { showsError: true },
  })
  const remove = useMutation({
    mutationFn: () => deleteTrickCriterion(trick.id),
    onSuccess: refresh,
    meta: { showsError: true },
  })

  const suggestion = suggestionQuery.data
  // Null when there is too little logged to read a bar out of.
  const suggested = suggestion?.bar ?? null

  return (
    <Stack gap="xs">
      <Group gap="xs">
        <BarIcon size={14} />
        <Text size="sm" fw={500}>
          {t('plans.review.bar')}
        </Text>
        {criterion ? <BarMark bar={criterion.bar} /> : null}
        <HelpLink topic="plans" label={t('plans.review.whatCountsHaving')} />
      </Group>
      {/* Dropped as soon as there is a bar: the query that read the
          suggestion is disabled from then on, but its answer stays
          cached, so the card would otherwise sit there suggesting a bar
          that has already been set. */}
      {!criterion && suggestion && suggested ? (
        <Alert color={neutralColor} p="xs">
          <Stack gap={4} align="flex-start">
            <Text size="xs">
              {t('plans.review.basedCountSessions', {
                count: suggestion.sessions,
                sessions: entityName('session', suggestion.sessions),
                best:
                  suggestion.best !== null
                    ? formatMetricValue(suggested.metric, suggestion.best)
                    : t('plans.review.unknown'),
                typical:
                  suggestion.typical !== null
                    ? formatMetricValue(suggested.metric, suggestion.typical)
                    : t('plans.review.unknown'),
              })}
            </Text>
            <Group gap="xs">
              <BarMark bar={suggested} />
              <Button
                size="compact-xs"
                onClick={() => save.mutate(suggested)}
                loading={save.isPending}
              >
                {t('plans.review.use')}
              </Button>
            </Group>
          </Stack>
        </Alert>
      ) : null}
      <BarEditor
        key={criterion?.id ?? 'new'}
        value={criterion?.bar ?? null}
        siteswap={trick.siteswap}
        presets={barPresets(trick.props)}
        withLimit={false}
        pending={save.isPending || remove.isPending}
        error={latestError(save, remove)}
        saveLabel={criterion ? t('plans.review.saveBar') : t('plans.review.setBar')}
        onSave={(bar) => save.mutate(bar)}
        onClear={criterion ? () => remove.mutate() : undefined}
        clearLabel={t('plans.review.clearBar')}
      />
    </Stack>
  )
}

/** The schedule as it stands: when the trick comes back, and how the algorithm rates it. */
function ScheduleSummary({ review }: { review: Review }) {
  const { t } = useTranslation()
  const schedule = review.schedule
  if (!schedule) {
    return (
      <Stack gap={2}>
        <Text size="xs" c="dimmed">
          {t('common.noEntityYet', { entity: entityName('schedule', 0) })}
        </Text>
        <Text size="xs" c="dimmed">
          {t('plans.review.trickComesBack')}
        </Text>
      </Stack>
    )
  }
  // eslint-disable-next-line react/purity -- reads the clock on purpose: whether it is overdue now
  const overdue = new Date(schedule.dueAt) <= new Date()
  return (
    <Group gap="xs" wrap="wrap">
      <StatusMark
        icon={DueIcon}
        color={overdue ? overdueColor : dueColor}
        tooltip={when(schedule.dueAt)}
      >
        {t('plans.review.due')} {relativeTime(schedule.dueAt)}
      </StatusMark>
      {schedule.intervalDays !== null ? (
        <Tooltip label={t('plans.review.howLongLast')}>
          <Text size="xs" c="dimmed">
            {t('plans.review.intervalDaysDayInterval', {
              intervalDays: schedule.intervalDays,
            })}
          </Text>
        </Tooltip>
      ) : null}
      {schedule.ease !== null ? (
        <Tooltip label={t('plans.review.howEasyAlgorithm')}>
          <Text size="xs" c="dimmed">
            {t('plans.review.ease', { ease: schedule.ease.toFixed(2) })}
          </Text>
        </Tooltip>
      ) : null}
      {schedule.lapses > 0 ? (
        <StatusMark color={overdueColor}>
          {schedule.lapses}{' '}
          {schedule.lapses === 1 ? t('plans.review.lapse') : t('plans.review.lapses')}
        </StatusMark>
      ) : null}
      {schedule.lastReviewedAt ? (
        <Text size="xs" c="dimmed">
          {t('plans.review.lastGraded')} {relativeTime(schedule.lastReviewedAt)}
        </Text>
      ) : null}
    </Group>
  )
}

/** One grading, with the schedule it produced, so the history stays readable after the algorithm is tuned. */
function HistoryRow({ event }: { event: ReviewEvent }) {
  const { t } = useTranslation()
  return (
    <Table.Tr>
      <Table.Td>
        <Text size="xs" c="dimmed">
          {when(event.gradedAt)}
        </Text>
      </Table.Td>
      <Table.Td>
        <StatusMark color={reviewGradeColors[event.grade]}>{gradeLabel[event.grade]}</StatusMark>
      </Table.Td>
      <Table.Td>
        <Tooltip
          label={
            event.source === 'derived'
              ? t('plans.review.readSessionsLogs')
              : t('plans.review.givenHand')
          }
        >
          <Text size="xs" c="dimmed">
            {event.source}
          </Text>
        </Tooltip>
      </Table.Td>
      <Table.Td>
        <Text size="xs">
          {event.achieved !== null && event.target !== null
            ? `${Math.round(event.achieved)} / ${Math.round(event.target)}`
            : '-'}
        </Text>
      </Table.Td>
      <Table.Td>
        <Text size="xs">
          {t('plans.review.intervalDaysAfterDEase', {
            intervalDaysAfter: event.intervalDaysAfter,
            easeAfter: event.easeAfter.toFixed(2),
          })}
        </Text>
      </Table.Td>
      <Table.Td>
        {event.sessionId ? (
          <Anchor component={Link} to={sessionHref(event.sessionId)} size="xs">
            {t('plans.review.session')}
          </Anchor>
        ) : null}
      </Table.Td>
    </Table.Tr>
  )
}

/** Grading by hand, and the two ways to stop a trick coming back: a snooze, and opting it out for good. */
function ReviewActions({ trickId, review }: { trickId: string; review: Review }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const key = reviewQueries.forTrick(trickId).queryKey
  const refresh = (updated?: Review) => {
    if (updated) queryClient.setQueryData(key, updated)
    queryClient.invalidateQueries({ queryKey: reviewQueries.all() })
    queryClient.invalidateQueries({ queryKey: trickQueries.allLeastRecent() })
  }
  const grade = useMutation({
    mutationFn: (g: ReviewGrade) => gradeTrick(trickId, uuidv7(), g),
    onSuccess: (updated) => {
      refresh(updated)
    },
    meta: { showsError: true },
  })
  const optOut = useMutation({
    mutationFn: (optedOut: boolean) => setReviewOptedOut(trickId, optedOut),
    onSuccess: (updated) => refresh(updated),
    meta: { showsError: true },
  })
  const snooze = useMutation({
    mutationFn: () => snoozeTrick(trickId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: key })
      refresh()
    },
    meta: { showsError: true },
  })

  return (
    <Stack gap="xs">
      <Stack gap={4}>
        <Group gap={4}>
          <Text size="sm" fw={500}>
            {t('plans.review.gradeHand')}
          </Text>
          <HelpLink topic="plans" label={t('plans.review.trickBarGraded')} />
        </Group>
        <Group gap="xs">
          {grades.map((g) => (
            <Button
              key={g}
              size="xs"
              variant="light"
              color={reviewGradeColors[g]}
              onClick={() => grade.mutate(g)}
              loading={grade.isPending && grade.variables === g}
            >
              {gradeLabel[g]}
            </Button>
          ))}
        </Group>
      </Stack>
      <Group gap="md" wrap="wrap">
        <Button
          size="xs"
          variant="subtle"
          color={neutralColor}
          leftSection={<SnoozeIcon size={14} />}
          onClick={() => snooze.mutate()}
          loading={snooze.isPending}
        >
          {t('plans.review.snooze')}
        </Button>
        <Tooltip label={t('plans.review.takesTrickReview')}>
          <Switch
            size="xs"
            label={
              <Group gap={4} wrap="nowrap">
                <ExcludeIcon size={12} />
                <Text size="xs">{t('plans.review.review')}</Text>
              </Group>
            }
            checked={review.schedule?.optedOut ?? false}
            onChange={(e) => optOut.mutate(e.currentTarget.checked)}
          />
        </Tooltip>
      </Group>
      <ErrorText error={latestError(grade, optOut, snooze)} />
    </Stack>
  )
}

/**
 * The trick page's review section, collapsed by default because it is
 * machinery rather than everyday reading: the bar, the schedule, the
 * gradings behind it, and the actions. A spaced-repetition schedule that
 * cannot be examined is impossible to trust or debug.
 */
export function TrickReview({ trick }: { trick: Trick }) {
  const { t } = useTranslation()
  const [opened, { toggle }] = useDisclosure(false)
  // Loaded whether or not the section is open: the "due" mark above is
  // the reason to show the schedule at all without unfolding the rest.
  const reviewQuery = useQuery(reviewQueries.forTrick(trick.id))
  const criterionQuery = useQuery(criterionQueries.forTrick(trick.id))
  const review = reviewQuery.data
  const criterion = criterionQuery.data ?? null

  return (
    <Stack gap={4}>
      <UnstyledButton onClick={toggle} aria-expanded={opened}>
        <Group gap="xs" wrap="nowrap">
          <ReviewIcon size={14} />
          <Text size="sm" fw={500}>
            {t('plans.review.and')}
          </Text>
          {criterion ? <BarMark bar={criterion.bar} /> : null}
          {review?.schedule ? (
            <StatusMark icon={DueIcon} color={dueColor}>
              {lowercaseFirst(t('plans.review.due2'))} {relativeTime(review.schedule.dueAt)}
            </StatusMark>
          ) : null}
          {opened ? <MoveUpIcon size={14} /> : <MoveDownIcon size={14} />}
        </Group>
      </UnstyledButton>
      <Collapse expanded={opened}>
        <Paper p="sm" radius="md">
          {reviewQuery.isLoading ? (
            <Loader />
          ) : reviewQuery.error ? (
            <Alert
              color={dangerColor}
              title={t('common.unableLoadNoun', {
                noun: lowercaseFirst(t('common.review')),
              })}
            >
              {errorMessage(reviewQuery.error)}
            </Alert>
          ) : review ? (
            <Stack gap="md">
              <CriterionSection trick={trick} />
              <Stack gap={4}>
                <Text size="sm" fw={500}>
                  {t('plans.review.schedule')}
                </Text>
                <ScheduleSummary review={review} />
              </Stack>
              <ReviewActions trickId={trick.id} review={review} />
              {review.history.length > 0 ? (
                <Stack gap={4}>
                  <Text size="sm" fw={500}>
                    {t('plans.review.gradings')}
                  </Text>
                  <Table.ScrollContainer minWidth={480}>
                    <Table verticalSpacing={4} horizontalSpacing="xs">
                      <Table.Thead>
                        <Table.Tr>
                          <Table.Th>{t('common.when')}</Table.Th>
                          <Table.Th>{t('plans.review.grade')}</Table.Th>
                          <Table.Th>{t('common.from')}</Table.Th>
                          <Table.Th>{t('common.achieved')}</Table.Th>
                          <Table.Th>{t('plans.review.became')}</Table.Th>
                          <Table.Th />
                        </Table.Tr>
                      </Table.Thead>
                      <Table.Tbody>
                        {review.history.map((event) => (
                          <HistoryRow key={event.id} event={event} />
                        ))}
                      </Table.Tbody>
                    </Table>
                  </Table.ScrollContainer>
                  {review.totalGradings > review.history.length ? (
                    <Text size="xs" c="dimmed">
                      {t('plans.review.latestLengthTotalGradings', {
                        length: review.history.length,
                        totalGradings: review.totalGradings,
                      })}
                    </Text>
                  ) : null}
                </Stack>
              ) : null}
            </Stack>
          ) : null}
        </Paper>
      </Collapse>
    </Stack>
  )
}
