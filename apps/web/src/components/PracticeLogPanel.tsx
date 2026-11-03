import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Button,
  Group,
  Stack,
  Table,
  Text,
  Textarea,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core'
import { UnsyncedMark } from './UnsyncedMark'
import { usePracticeSessions, useSessionLogs } from '../hooks/usePracticeReads'
import {
  BackIcon,
  DeleteIcon,
  FilterIcon,
  PlanIcon,
  PlayIcon,
  SessionEndedIcon,
  SessionOngoingIcon,
  SessionPausedIcon,
  SnoozeIcon,
  StaleIcon,
  TemplateIcon,
} from '../icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useBackNavigation } from '../hooks/useBackNavigation'
import { legacyResourceHref } from '../lib/routes'
import {
  createPracticeSession,
  deletePracticeLog,
  deletePracticeSession,
  practiceQueries,
  setSessionConstraints,
  snoozeTrick,
  unsnoozeTrick,
  updatePracticeSession,
  outboxMutation,
} from '../api/practice'
import { ALL_TRICKS_LIMIT, trickLabel, trickQueries } from '../api/tricks'
import { settingsQueries } from '../api/settings'
import type { PracticeLog, PracticeSession, Trick } from '../api/types'
import { formatDuration, formatLogValue } from '../lib/duration'
import { truncate } from '../lib/text'
import { invalidateConstraints, invalidatePracticeData } from '../lib/invalidate'
import { isPaused, practicedSeconds, startedOverADayAgo } from '../lib/practiceSession'
import { uuidv7 } from '../lib/uuid'
import { useActiveSession, useConstrainedSessionId } from '../context/activeSession'
import { AddToUpNextButton } from './AddToUpNextButton'
import { DeleteConfirmModal } from './DeleteConfirmModal'
import { HandSideBadge } from './HandSide'
import { EndSessionDialog } from './EndSessionDialog'
import { LogPracticeForm } from './LogPracticeForm'
import { PlanDetail } from './PlanDetail'
import { PlanEntries } from './PlanEntries'
import { PracticePlans } from './PracticePlans'
import { PracticeRoutines } from './PracticeRoutines'
import { RequireSession } from './RequireSession'
import { PracticePreview } from './landing/LandingPreviews'
import { SignedOutPitch } from './landing/SignedOutPitch'
import { ResponsiveDataTable } from './ResponsiveDataTable'
import { ReviewQueue } from './ReviewQueue'
import { SessionControls } from './SessionControls'
import { SessionlessLogs } from './SessionlessLogs'
import { SessionTimesEditor } from './SessionTimesEditor'
import { TemplateDetail } from './TemplateDetail'
import { NewTemplateModal } from './TemplateForm'
import { TrainingConstraints } from './TrainingConstraints'
import { trickHref, sessionHref } from '../lib/routes'
import { dangerColor, neutralColor, recordingColor, warningColor } from '../colors'
import { statsQueries } from '../api/stats'

/** Longer trick names are cut short so the quick-log forms line up. */
const SUGGESTION_NAME_LENGTH = 25

/** "a month" for 30 days, "2 weeks" for 14, else "N days": how long a snooze lasts. */
function snoozeLength(days: number): string {
  if (days === 30) return 'a month'
  if (days % 7 === 0) return days === 7 ? 'a week' : `${days / 7} weeks`
  return days === 1 ? 'a day' : `${days} days`
}

/** How many stale tricks the suggestions panel offers at a time. */
const SUGGESTION_COUNT = 3

/**
 * Tricks that haven't been logged in a while, each with an inline
 * quick-log form and a snooze button that hides it for a while (a month
 * by default, set in the user's settings).
 */
/** Says a suggestion list keeps to the running session's training constraints. */
function ConstrainedNote() {
  return (
    <Tooltip label="Only tricks that keep to this session's constraints">
      <Badge size="xs" variant="outline" leftSection={<FilterIcon size={10} />}>
        Constrained
      </Badge>
    </Tooltip>
  )
}

function Suggestions() {
  const queryClient = useQueryClient()
  const constrainedBy = useConstrainedSessionId()
  const query = useQuery(trickQueries.leastRecent(SUGGESTION_COUNT, true, constrainedBy))
  const settingsQuery = useQuery(settingsQueries.current())
  const [snoozed, setSnoozed] = useState<{ trick: Trick; until: string } | null>(null)
  const refresh = () => queryClient.invalidateQueries({ queryKey: trickQueries.allLeastRecent() })
  const snooze = useMutation({
    mutationFn: (trick: Trick) => snoozeTrick(trick.id),
    onSuccess: (until, trick) => {
      setSnoozed({ trick, until })
      refresh()
    },
  })
  const undo = useMutation({
    mutationFn: (trick: Trick) => unsnoozeTrick(trick.id),
    onSuccess: () => {
      setSnoozed(null)
      refresh()
    },
  })
  const suggestions = query.data ?? []
  if (suggestions.length === 0 && !snoozed) return null
  const length = snoozeLength(settingsQuery.data?.snoozeDays ?? 30)

  return (
    <Stack gap={4}>
      <Group gap={4}>
        <StaleIcon size={14} />
        <Text size="sm" fw={500}>
          Haven't practiced in a while
        </Text>
        {constrainedBy ? <ConstrainedNote /> : null}
      </Group>
      {/* Rows rather than a fixed table: on a phone the name and the form
          wrap onto two lines, and the snooze button keeps its own column. */}
      <Stack gap={6} maw={640}>
        {suggestions.map((s) => {
          const name = trickLabel(s.trick)
          const short = truncate(name, SUGGESTION_NAME_LENGTH)
          return (
            <Group key={s.trick.id} gap="xs" wrap="nowrap" align="flex-start">
              <Group gap={4} wrap="wrap" flex={1} miw={0}>
                <Tooltip label={name} disabled={short === name}>
                  <Anchor
                    component={Link}
                    to={trickHref(s.trick.id)}
                    size="sm"
                    w={200}
                    pt={4}
                    style={{ whiteSpace: 'nowrap' }}
                  >
                    {short}
                  </Anchor>
                </Tooltip>
                <LogPracticeForm trickId={s.trick.id} siteswap={s.trick.siteswap} />
              </Group>
              <AddToUpNextButton trickId={s.trick.id} trickName={name} compact />
              <Tooltip label={`Snooze: hide it here for ${length}`}>
                <ActionIcon
                  color={neutralColor}
                  aria-label={`Snooze ${name}`}
                  onClick={() => snooze.mutate(s.trick)}
                  loading={snooze.isPending && snooze.variables?.id === s.trick.id}
                >
                  <SnoozeIcon size={16} />
                </ActionIcon>
              </Tooltip>
            </Group>
          )
        })}
      </Stack>
      {snoozed ? (
        <Group gap={6}>
          <Text size="xs" c="dimmed">
            Snoozed {trickLabel(snoozed.trick)} until{' '}
            {new Date(snoozed.until).toLocaleDateString([], { dateStyle: 'medium' })}.
          </Text>
          <Button
            size="compact-xs"
            variant="subtle"
            onClick={() => undo.mutate(snoozed.trick)}
            loading={undo.isPending}
          >
            Undo
          </Button>
        </Group>
      ) : null}
    </Stack>
  )
}

function SessionLogCount({ sessionId }: { sessionId: string }) {
  const query = useSessionLogs(sessionId)
  return (
    <Text size="xs" c="dimmed">
      {query.data?.length ?? 0} logs
    </Text>
  )
}

/** A session's state as a small icon, its name in the tooltip and for screen readers. */
function SessionStatus({ session }: { session: PracticeSession }) {
  const [label, Icon, color] = session.endedAt
    ? (['ended', SessionEndedIcon, 'dimmed'] as const)
    : isPaused(session)
      ? (['paused', SessionPausedIcon, neutralColor] as const)
      : (['ongoing', SessionOngoingIcon, recordingColor] as const)
  return (
    <Tooltip label={label}>
      <Text component="span" c={color} role="img" aria-label={label} display="inline-flex">
        <Icon size={16} weight="fill" />
      </Text>
    </Tooltip>
  )
}

const sessionStarted = (session: PracticeSession) => (
  <Anchor component={Link} to={sessionHref(session.id)} size="sm">
    {new Date(session.startedAt).toLocaleString()}
  </Anchor>
)
const sessionDuration = (session: PracticeSession) =>
  session.endedAt ? formatDuration(practicedSeconds(session)) : '–'

function SessionList() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [location, setLocation] = useState('')
  const sessionsQuery = usePracticeSessions()
  const running = useActiveSession()
  // A forgotten session takes no new logs: it's asked about instead.
  const activeSession = running.forgotten ? null : running.session
  const [endingForgotten, setEndingForgotten] = useState<'end' | 'start' | null>(null)

  const startMutation = useMutation({
    ...outboxMutation,
    mutationFn: (id: string) =>
      createPracticeSession(id, new Date().toISOString(), location || undefined),
    onSuccess: (_session, id) => {
      setLocation('')
      queryClient.invalidateQueries({ queryKey: practiceQueries.sessions().queryKey })
      navigate(sessionHref(id))
    },
  })

  const start = () => {
    if (running.forgotten) setEndingForgotten('start')
    else startMutation.mutate(uuidv7())
  }

  return (
    <Stack gap="sm">
      {running.forgotten && running.session && running.suggestedEnd ? (
        <>
          <Alert color={warningColor} title="A session was never ended">
            <Group justify="space-between" gap="xs">
              <Text size="sm">
                Your session from{' '}
                {new Date(running.session.startedAt).toLocaleString([], {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}{' '}
                is still running. Starting a new one asks when it ended.
              </Text>
              <Button
                size="xs"
                variant="light"
                color={warningColor}
                onClick={() => setEndingForgotten('end')}
              >
                Set when it ended
              </Button>
            </Group>
          </Alert>
          <EndSessionDialog
            key={running.session.id}
            session={running.session}
            suggestedEnd={running.suggestedEnd}
            opened={endingForgotten !== null}
            onClose={() => setEndingForgotten(null)}
            confirmLabel={
              endingForgotten === 'start' ? 'End it and start a new one' : 'End session'
            }
            onEnded={() => {
              if (endingForgotten === 'start') startMutation.mutate(uuidv7())
            }}
          />
        </>
      ) : null}

      <PracticePlans />

      <PracticeRoutines />

      <ReviewQueue />

      <Suggestions />

      <Stack gap={4}>
        <Text size="sm" fw={500}>
          {activeSession ? 'Log practice' : 'Log without a session'}
        </Text>
        <LogPracticeForm sessionId={activeSession?.id} />
      </Stack>

      <Group justify="space-between" align="flex-end">
        <Text size="sm" fw={500}>
          Sessions
        </Text>
        <Group gap="xs" wrap="nowrap">
          {activeSession ? (
            <SessionControls session={activeSession} />
          ) : (
            <>
              <Button
                size="xs"
                leftSection={<PlayIcon size={14} />}
                onClick={start}
                loading={startMutation.isPending}
              >
                Start session
              </Button>
              <TextInput
                size="xs"
                placeholder="Location (optional)"
                aria-label="Location"
                value={location}
                onChange={(e) => setLocation(e.currentTarget.value)}
                w={160}
              />
            </>
          )}
        </Group>
      </Group>

      {sessionsQuery.data && sessionsQuery.data.length > 0 ? (
        <ResponsiveDataTable<PracticeSession>
          records={sessionsQuery.data}
          verticalSpacing="xs"
          renderCard={(session) => (
            <Stack gap={2}>
              <Group gap="xs" justify="space-between" wrap="nowrap">
                {sessionStarted(session)}
                <Group gap={4} wrap="nowrap">
                  <SessionStatus session={session} />
                  <UnsyncedMark id={session.id} />
                </Group>
              </Group>
              <Group gap={6} wrap="nowrap">
                <Text size="xs" c="dimmed">
                  {[session.location, sessionDuration(session)].filter(Boolean).join(' · ')} ·
                </Text>
                <SessionLogCount sessionId={session.id} />
              </Group>
            </Stack>
          )}
          columns={[
            { accessor: 'startedAt', title: 'Started', render: sessionStarted },
            {
              accessor: 'status',
              title: 'Status',
              render: (session) => (
                <Group gap={4} wrap="nowrap">
                  <SessionStatus session={session} />
                  <UnsyncedMark id={session.id} />
                </Group>
              ),
            },
            { accessor: 'location', title: 'Location', render: (s) => s.location ?? '–' },
            { accessor: 'duration', title: 'Duration', render: sessionDuration },
            {
              accessor: 'logs',
              title: 'Logs',
              render: (session) => <SessionLogCount sessionId={session.id} />,
            },
          ]}
        />
      ) : (
        <Text size="sm" c="dimmed">
          No sessions yet.
        </Text>
      )}
    </Stack>
  )
}

const logValue = formatLogValue

/** One of a session's logs: when, which trick, what was logged, and a delete button. */
function SessionLogRow({ log, trickName }: { log: PracticeLog; trickName?: string }) {
  const queryClient = useQueryClient()
  const [confirming, setConfirming] = useState(false)
  const name = trickName ?? 'view trick'
  const remove = async () => {
    await deletePracticeLog(log.id)
    if (log.sessionId)
      queryClient.invalidateQueries({
        queryKey: practiceQueries.sessionLogs(log.sessionId).queryKey,
      })
    invalidatePracticeData(queryClient, log.trickId)
  }

  return (
    <Table.Tr>
      <Table.Td w={90}>
        <Text size="xs" c="dimmed">
          {new Date(log.performedAt).toLocaleTimeString()}
        </Text>
      </Table.Td>
      <Table.Td>
        <Anchor component={Link} to={trickHref(log.trickId)} size="sm">
          {name}
        </Anchor>
      </Table.Td>
      <Table.Td>
        <Group gap={6} wrap="nowrap">
          <Text size="sm">{logValue(log)}</Text>
          {log.side ? <HandSideBadge side={log.side} /> : null}
          <UnsyncedMark id={log.id} />
        </Group>
      </Table.Td>
      <Table.Td w={40}>
        <Tooltip label="Delete log">
          <ActionIcon
            color={dangerColor}
            aria-label={`Delete the ${name} log`}
            onClick={() => setConfirming(true)}
          >
            <DeleteIcon size={16} />
          </ActionIcon>
        </Tooltip>
        <DeleteConfirmModal
          opened={confirming}
          onClose={() => setConfirming(false)}
          what="this log"
          onConfirm={remove}
        >
          <Text size="sm">
            {name}: {logValue(log)}, logged at {new Date(log.performedAt).toLocaleTimeString()}.
          </Text>
        </DeleteConfirmModal>
      </Table.Td>
    </Table.Tr>
  )
}

/** Deletes a session once it's empty; one with logs has to be emptied first, so no practice goes with it. */
function DeleteSessionButton({
  session,
  logCount,
  onDeleted,
}: {
  session: PracticeSession
  logCount?: number
  onDeleted: () => void
}) {
  const queryClient = useQueryClient()
  const [confirming, setConfirming] = useState(false)
  const empty = logCount === 0
  const remove = async () => {
    await deletePracticeSession(session.id)
    queryClient.invalidateQueries({ queryKey: practiceQueries.sessions().queryKey })
    queryClient.invalidateQueries({ queryKey: statsQueries.allActivity() })
    onDeleted()
  }

  return (
    <>
      <Tooltip
        label={
          empty ? 'Delete session' : 'Only an empty session can be deleted: delete its logs first'
        }
      >
        <ActionIcon
          color={dangerColor}
          aria-label="Delete session"
          // data-disabled rather than disabled: a disabled button gets no
          // hover, so the tooltip explaining why would never show.
          data-disabled={!empty || undefined}
          onClick={() => empty && setConfirming(true)}
        >
          <DeleteIcon size={16} />
        </ActionIcon>
      </Tooltip>
      <DeleteConfirmModal
        opened={confirming}
        onClose={() => setConfirming(false)}
        what="this session"
        onConfirm={remove}
      >
        <Text size="sm">
          The session started {new Date(session.startedAt).toLocaleString()}
          {session.location ? ` at ${session.location}` : ''}. It has no logs.
        </Text>
      </DeleteConfirmModal>
    </>
  )
}

/** Session detail: its logs (linking back to each trick), at /apps/practice-log/sessions/<id>. */
function SessionDetail({
  sessionId,
  onBack,
  onDeleted,
}: {
  sessionId: string
  onBack: () => void
  onDeleted: () => void
}) {
  const queryClient = useQueryClient()
  const sessionsQuery = usePracticeSessions()
  const session = sessionsQuery.data?.find((s) => s.id === sessionId)
  const logsQuery = useSessionLogs(sessionId)
  // Owned tricks plus any readable trick the user has logged, so logs
  // against built-in tricks get a name too.
  const tricksQuery = useQuery(trickQueries.leastRecent(ALL_TRICKS_LIMIT))
  const trickNames = new Map((tricksQuery.data ?? []).map((s) => [s.trick.id, trickLabel(s.trick)]))

  const [noteDraft, setNoteDraft] = useState<string | null>(null)
  const noteValue = noteDraft ?? session?.note ?? ''
  const [savingTemplate, setSavingTemplate] = useState(false)

  const noteMutation = useMutation({
    ...outboxMutation,
    mutationFn: (note: string) => updatePracticeSession(sessionId, { note }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: practiceQueries.sessions().queryKey }),
  })

  return (
    <Stack gap="sm">
      <Group gap="xs" justify="space-between">
        <Group gap="xs">
          <ActionIcon aria-label="Back" onClick={onBack}>
            <BackIcon size={16} />
          </ActionIcon>
          <Title order={4}>
            {session ? new Date(session.startedAt).toLocaleString() : 'Session'}
          </Title>
        </Group>
        {session ? (
          <Group gap="xs" wrap="nowrap">
            <Tooltip label="Keep this session's plan as a routine to run again">
              <Button
                size="xs"
                variant="subtle"
                leftSection={<TemplateIcon size={14} />}
                onClick={() => setSavingTemplate(true)}
              >
                Save as routine
              </Button>
            </Tooltip>
            <SessionControls session={session} />
            <DeleteSessionButton
              session={session}
              logCount={logsQuery.data?.length}
              onDeleted={onDeleted}
            />
          </Group>
        ) : null}
      </Group>

      {session ? <SessionTimesEditor key={session.updatedAt} session={session} /> : null}

      {session ? (
        <TrainingConstraints
          value={session.constraints}
          readOnly={session.endedAt !== null}
          onSave={async (constraints) => {
            await setSessionConstraints(session.id, constraints)
            invalidateConstraints(queryClient)
          }}
        />
      ) : null}

      {/* The plan the session is practising: the same entries it was
          planned with, now reading their progress from the logs. */}
      <Stack gap={4}>
        <Group gap={4}>
          <PlanIcon size={14} />
          <Text size="sm" fw={500}>
            Plan
          </Text>
        </Group>
        <PlanEntries
          sessionId={sessionId}
          live={session !== undefined && session.endedAt === null}
          constraints={session?.constraints}
        />
      </Stack>

      <NewTemplateModal
        opened={savingTemplate}
        onClose={() => setSavingTemplate(false)}
        fromSessionId={sessionId}
        title="Save this session as a routine"
      />

      <Stack gap={4}>
        <Text size="sm" fw={500}>
          Log practice
        </Text>
        {session && startedOverADayAgo(session) ? (
          <Alert color={warningColor} p="xs">
            <Text size="xs">
              This session started{' '}
              {new Date(session.startedAt).toLocaleString([], {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
              , over a day ago. Logs added here go into it
              {session.endedAt ? ', dated to when it ended' : ''}.
            </Text>
          </Alert>
        ) : null}
        {/* Logged after an ended session, a log is dated to its end so it counts on the session's day. */}
        <LogPracticeForm sessionId={sessionId} performedAt={session?.endedAt ?? undefined} />
      </Stack>

      <Textarea
        label="Notes"
        placeholder="How did it go?"
        autosize
        minRows={2}
        value={noteValue}
        onChange={(e) => setNoteDraft(e.currentTarget.value)}
        onBlur={() => {
          if (noteDraft !== null && noteDraft !== (session?.note ?? '')) {
            noteMutation.mutate(noteDraft)
          }
        }}
      />

      <Stack gap={4}>
        <Text size="sm" fw={500}>
          Logs
        </Text>
        {logsQuery.data && logsQuery.data.length > 0 ? (
          <Table verticalSpacing={4} highlightOnHover>
            <Table.Tbody>
              {logsQuery.data.map((l) => (
                <SessionLogRow key={l.id} log={l} trickName={trickNames.get(l.trickId)} />
              ))}
            </Table.Tbody>
          </Table>
        ) : (
          <Text size="xs" c="dimmed">
            No logs yet.
          </Text>
        )}
      </Stack>

      {session ? <SessionlessLogs session={session} trickNames={trickNames} /> : null}
    </Stack>
  )
}

function PracticeLogOrSessionDetail() {
  const { sessionId, planId, templateId } = useParams()
  const { back, leave } = useBackNavigation('/apps/practice-log')
  const legacy = legacyResourceHref(useLocation().search)
  if (legacy) return <Navigate to={legacy} replace />
  if (sessionId) {
    return <SessionDetail key={sessionId} sessionId={sessionId} onBack={back} onDeleted={leave} />
  }
  if (planId) {
    return <PlanDetail key={planId} planId={planId} onBack={back} onDeleted={leave} />
  }
  if (templateId) {
    return (
      <TemplateDetail key={templateId} templateId={templateId} onBack={back} onDeleted={leave} />
    )
  }
  return <SessionList />
}

/** The practice log without an account: what it tracks, over a made-up year. */
function PracticeLogPitch() {
  return (
    <SignedOutPitch
      title="Practice with a plan"
      guest
      actions={
        <Group gap="xs">
          <Button component={Link} to="/apps/game" variant="light">
            Try the Siteswap Game
          </Button>
        </Group>
      }
      preview={<PracticePreview />}
    >
      Log catches or time for each trick, group them into sessions, plan what to practise next, and
      let spaced repetition say which tricks are due. Your streak and a calendar of the year show
      how it adds up.
    </SignedOutPitch>
  )
}

/**
 * Practice Log mini-app (#87): plans and routines waiting to be
 * practised, the review queue, sessions and their logs, and a
 * suggestions widget for tricks that haven't been logged in a while.
 * Gated on a session: without one, says what it does over example data.
 */
export default function PracticeLogPanel() {
  return (
    <RequireSession signedOut={<PracticeLogPitch />}>
      <PracticeLogOrSessionDetail />
    </RequireSession>
  )
}
