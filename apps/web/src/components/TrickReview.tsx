import {
  Alert,
  Anchor,
  Badge,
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
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { BarIcon, ExcludeIcon, MoveDownIcon, MoveUpIcon, ReviewIcon, SnoozeIcon } from '../icons'
import { errorMessage } from '../api/auth'
import {
  deleteTrickCriterion,
  fetchCriterionSuggestion,
  fetchTrickCriterion,
  setTrickCriterion,
} from '../api/criteria'
import { snoozeTrick } from '../api/practice'
import { fetchTrickReview, gradeTrick, setReviewOptedOut } from '../api/reviews'
import type { Bar, Review, ReviewEvent, ReviewGrade, Trick } from '../api/types'
import { barPresets } from '../lib/bar'
import { formatMetricValue } from '../lib/duration'
import { relativeTime } from '../lib/relativeTime'
import { sessionHref } from '../lib/routes'
import { uuidv7 } from '../lib/uuid'
import { dangerColor, dueColor, neutralColor, overdueColor, reviewGradeColors } from '../colors'
import { BarBadge, BarEditor } from './BarEditor'
import { HelpLink } from './HelpLink'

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
 * easy warmup override cannot stretch the intervals (docs/adr/0002).
 */
function CriterionSection({ trick }: { trick: Trick }) {
  const queryClient = useQueryClient()
  const key = ['trick-criterion', trick.id]
  const criterionQuery = useQuery({ queryKey: key, queryFn: () => fetchTrickCriterion(trick.id) })
  const criterion = criterionQuery.data ?? null
  const suggestionQuery = useQuery({
    queryKey: ['criterion-suggestion', trick.id],
    queryFn: () => fetchCriterionSuggestion(trick.id),
    enabled: criterionQuery.isSuccess && criterion === null,
  })
  const [error, setError] = useState<string | null>(null)
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: key })
    queryClient.invalidateQueries({ queryKey: ['practice-criteria'] })
    queryClient.invalidateQueries({ queryKey: ['plan-entries'] })
  }
  const save = useMutation({
    // The id is only used when the bar is new, and a client-minted id has
    // to be a v7, so a fresh one is sent every time.
    mutationFn: (bar: Bar) => setTrickCriterion(trick.id, uuidv7(), bar),
    onSuccess: () => {
      setError(null)
      refresh()
    },
    onError: async (err) => setError(await errorMessage(err)),
  })
  const remove = useMutation({
    mutationFn: () => deleteTrickCriterion(trick.id),
    onSuccess: refresh,
    onError: async (err) => setError(await errorMessage(err)),
  })

  const suggestion = suggestionQuery.data
  // Null when there is too little logged to read a bar out of.
  const suggested = suggestion?.bar ?? null

  return (
    <Stack gap="xs">
      <Group gap="xs">
        <BarIcon size={14} />
        <Text size="sm" fw={500}>
          The bar
        </Text>
        {criterion ? <BarBadge bar={criterion.bar} /> : null}
        <HelpLink
          topic="plans"
          label="What counts as having practised this trick in one session. A plan entry without a bar of its own uses this one, and the review grade is always read against it."
        />
      </Group>
      {/* Dropped as soon as there is a bar: the query that read the
          suggestion is disabled from then on, but its answer stays
          cached, so the card would otherwise sit there suggesting a bar
          that has already been set. */}
      {!criterion && suggestion && suggested ? (
        <Alert color={neutralColor} p="xs" variant="light">
          <Stack gap={4} align="flex-start">
            <Text size="xs">
              Read from {suggestion.sessions} {suggestion.sessions === 1 ? 'session' : 'sessions'}:
              your best is{' '}
              {suggestion.best !== null
                ? formatMetricValue(suggested.metric, suggestion.best)
                : 'unknown'}
              , typically{' '}
              {suggestion.typical !== null
                ? formatMetricValue(suggested.metric, suggestion.typical)
                : 'unknown'}
              .
            </Text>
            <Group gap="xs">
              <BarBadge bar={suggested} />
              <Button
                size="compact-xs"
                onClick={() => save.mutate(suggested)}
                loading={save.isPending}
              >
                Use this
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
        pending={save.isPending || remove.isPending}
        error={error}
        saveLabel={criterion ? 'Save the bar' : 'Set the bar'}
        onSave={(bar) => save.mutate(bar)}
        onClear={criterion ? () => remove.mutate() : undefined}
        clearLabel="Clear the bar"
      />
    </Stack>
  )
}

/** The schedule as it stands: when the trick comes back, and how the algorithm rates it. */
function ScheduleSummary({ review }: { review: Review }) {
  const schedule = review.schedule
  if (!schedule) {
    return (
      <Text size="xs" c="dimmed">
        No schedule yet. This trick comes back around on staleness, under "Haven't practiced in a
        while", until it is graded once.
      </Text>
    )
  }
  const overdue = new Date(schedule.dueAt) <= new Date()
  return (
    <Group gap="xs" wrap="wrap">
      <Tooltip label={when(schedule.dueAt)}>
        <Badge size="sm" variant="light" color={overdue ? overdueColor : dueColor}>
          Due {relativeTime(schedule.dueAt)}
        </Badge>
      </Tooltip>
      {schedule.intervalDays !== null ? (
        <Tooltip label="How long the last grade pushed it out">
          <Badge size="sm" variant="light" color={neutralColor}>
            {schedule.intervalDays} day interval
          </Badge>
        </Tooltip>
      ) : null}
      {schedule.ease !== null ? (
        <Tooltip label="How easy the algorithm thinks it is; a higher ease stretches the interval faster">
          <Badge size="sm" variant="light" color={neutralColor}>
            ease {schedule.ease.toFixed(2)}
          </Badge>
        </Tooltip>
      ) : null}
      {schedule.lapses > 0 ? (
        <Badge size="sm" variant="light" color={overdueColor}>
          {schedule.lapses} {schedule.lapses === 1 ? 'lapse' : 'lapses'}
        </Badge>
      ) : null}
      {schedule.lastReviewedAt ? (
        <Text size="xs" c="dimmed">
          last graded {relativeTime(schedule.lastReviewedAt)}
        </Text>
      ) : null}
    </Group>
  )
}

/** One grading, with the schedule it produced, so the history stays readable after the algorithm is tuned. */
function HistoryRow({ event }: { event: ReviewEvent }) {
  return (
    <Table.Tr>
      <Table.Td>
        <Text size="xs" c="dimmed">
          {when(event.gradedAt)}
        </Text>
      </Table.Td>
      <Table.Td>
        <Badge size="xs" color={reviewGradeColors[event.grade]}>
          {gradeLabel[event.grade]}
        </Badge>
      </Table.Td>
      <Table.Td>
        <Tooltip
          label={
            event.source === 'derived'
              ? "Read from the session's logs against the bar"
              : 'Given by hand'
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
          {event.intervalDaysAfter}d, ease {event.easeAfter.toFixed(2)}
        </Text>
      </Table.Td>
      <Table.Td>
        {event.sessionId ? (
          <Anchor component={Link} to={sessionHref(event.sessionId)} size="xs">
            session
          </Anchor>
        ) : null}
      </Table.Td>
    </Table.Tr>
  )
}

/** Grading by hand, and the two ways to stop a trick coming back: a snooze, and opting it out for good. */
function ReviewActions({ trickId, review }: { trickId: string; review: Review }) {
  const queryClient = useQueryClient()
  const key = ['trick-review', trickId]
  const [error, setError] = useState<string | null>(null)
  const refresh = (updated?: Review) => {
    if (updated) queryClient.setQueryData(key, updated)
    queryClient.invalidateQueries({ queryKey: ['reviews-due'] })
    queryClient.invalidateQueries({ queryKey: ['least-recent'] })
  }
  const grade = useMutation({
    mutationFn: (g: ReviewGrade) => gradeTrick(trickId, uuidv7(), g),
    onSuccess: (updated) => {
      setError(null)
      refresh(updated)
    },
    onError: async (err) => setError(await errorMessage(err)),
  })
  const optOut = useMutation({
    mutationFn: (optedOut: boolean) => setReviewOptedOut(trickId, optedOut),
    onSuccess: (updated) => refresh(updated),
    onError: async (err) => setError(await errorMessage(err)),
  })
  const snooze = useMutation({
    mutationFn: () => snoozeTrick(trickId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: key })
      refresh()
    },
    onError: async (err) => setError(await errorMessage(err)),
  })

  return (
    <Stack gap="xs">
      <Stack gap={4}>
        <Group gap={4}>
          <Text size="sm" fw={500}>
            Grade it by hand
          </Text>
          <HelpLink
            topic="plans"
            label="A trick with a bar is graded automatically when the session ends. Grade it here when there is no bar to read, or when you disagree with what was read."
          />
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
          Snooze
        </Button>
        <Tooltip label="Takes the trick out of the review queue. Yours only: review state is per user, not a property of the pattern.">
          <Switch
            size="xs"
            label={
              <Group gap={4} wrap="nowrap">
                <ExcludeIcon size={12} />
                <Text size="xs">Out of review</Text>
              </Group>
            }
            checked={review.schedule?.optedOut ?? false}
            onChange={(e) => optOut.mutate(e.currentTarget.checked)}
          />
        </Tooltip>
      </Group>
      {error ? (
        <Text size="xs" c={dangerColor}>
          {error}
        </Text>
      ) : null}
    </Stack>
  )
}

/**
 * The trick page's review section, collapsed by default because it is
 * machinery rather than everyday reading: the bar, the schedule, the
 * gradings behind it, and the actions. A spaced-repetition schedule that
 * cannot be examined is impossible to trust or debug (docs/adr/0002).
 */
export function TrickReview({ trick }: { trick: Trick }) {
  const [opened, { toggle }] = useDisclosure(false)
  // Loaded whether or not the section is open: the "due" badge above is
  // the reason to show the schedule at all without unfolding the rest.
  const reviewQuery = useQuery({
    queryKey: ['trick-review', trick.id],
    queryFn: () => fetchTrickReview(trick.id),
  })
  const criterionQuery = useQuery({
    queryKey: ['trick-criterion', trick.id],
    queryFn: () => fetchTrickCriterion(trick.id),
  })
  const review = reviewQuery.data
  const criterion = criterionQuery.data ?? null

  return (
    <Stack gap={4}>
      <UnstyledButton onClick={toggle} aria-expanded={opened}>
        <Group gap="xs" wrap="nowrap">
          <ReviewIcon size={14} />
          <Text size="sm" fw={500}>
            Review and the bar
          </Text>
          {criterion ? <BarBadge bar={criterion.bar} /> : null}
          {review?.schedule ? (
            <Badge size="sm" variant="light" color={dueColor}>
              due {relativeTime(review.schedule.dueAt)}
            </Badge>
          ) : null}
          {opened ? <MoveUpIcon size={14} /> : <MoveDownIcon size={14} />}
        </Group>
      </UnstyledButton>
      <Collapse expanded={opened}>
        <Paper withBorder p="sm" radius="md">
          {reviewQuery.isLoading ? (
            <Loader size="sm" />
          ) : reviewQuery.error ? (
            <Alert color={dangerColor} title="Unable to load the review">
              {(reviewQuery.error as Error).message}
            </Alert>
          ) : review ? (
            <Stack gap="md">
              <CriterionSection trick={trick} />
              <Stack gap={4}>
                <Text size="sm" fw={500}>
                  The schedule
                </Text>
                <ScheduleSummary review={review} />
              </Stack>
              <ReviewActions trickId={trick.id} review={review} />
              {review.history.length > 0 ? (
                <Stack gap={4}>
                  <Text size="sm" fw={500}>
                    Gradings
                  </Text>
                  <Table verticalSpacing={4} horizontalSpacing="xs">
                    <Table.Thead>
                      <Table.Tr>
                        <Table.Th>When</Table.Th>
                        <Table.Th>Grade</Table.Th>
                        <Table.Th>From</Table.Th>
                        <Table.Th>Achieved</Table.Th>
                        <Table.Th>Became</Table.Th>
                        <Table.Th />
                      </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                      {review.history.map((event) => (
                        <HistoryRow key={event.id} event={event} />
                      ))}
                    </Table.Tbody>
                  </Table>
                  {review.totalGradings > review.history.length ? (
                    <Text size="xs" c="dimmed">
                      The latest {review.history.length} of {review.totalGradings} gradings.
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
