import { capitalizeFirst, lowercaseFirst } from '../lib/translationText'
import {
  ActionIcon,
  Alert,
  Anchor,
  Button,
  Group,
  Menu,
  Stack,
  Table,
  Text,
  Textarea,
  Title,
  Tooltip,
} from '@mantine/core'
import { UnsyncedMark } from './UnsyncedMark'
import { usePracticeSessions, useSessionLogs } from '../hooks/usePracticeReads'
import {
  TagIcon,
  PlayIcon,
  SessionOngoingIcon,
  SessionPausedIcon,
  SnoozeIcon,
  PlzIcon,
  TemplateIcon,
} from '../icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useBackNavigation } from '../hooks/useBackNavigation'
import { legacyResourceHref } from '../lib/routes'
import {
  createPracticeSession,
  practiceQueries,
  setSessionConstraints,
  snoozeTrick,
  unsnoozeTrick,
  updatePracticeSession,
} from '../api/practice'
import { ALL_TRICKS_LIMIT, trickLabel, trickQueries } from '../api/tricks'
import { settingsQueries } from '../api/settings'
import { profileQueries } from '../api/profile'
import type { PracticeLog, PracticeSession, Trick } from '../api/types'
import { formatDuration, formatLogValue } from '../lib/duration'
import { truncate } from '../lib/text'
import { invalidateConstraints } from '../lib/invalidate'
import {
  formatSessionDateTime,
  isPaused,
  practicedSeconds,
  startedOverADayAgo,
} from '../lib/practiceSession'
import { uuidv7 } from '../lib/uuid'
import { useActiveSession, useConstrainedSessionId } from '../context/activeSession'
import { AddToUpNextButton } from './AddToUpNextButton'
import { EntityActions } from './entity/EntityActions'
import { practiceLogModel, sessionModel } from './entity/models'
import { HandSideLabel } from './HandSide'
import { EndSessionDialog } from './EndSessionDialog'
import { AddPastSessionButton } from './PastSessionModal'
import { LogPracticeForm } from './LogPracticeForm'
import { useLogRequest } from '../hooks/useLogRequest'
import { LogTrickButton } from './LogTrickButton'
import { PlanDetail } from './PlanDetail'
import { PlanEntries } from './PlanEntries'
import { PracticePlans } from './PracticePlans'
import { PracticeRoutines } from './PracticeRoutines'
import { ResponsiveDataTable } from './ResponsiveDataTable'
import { ConstrainedNote, ReviewQueue } from './ReviewQueue'
import { StatusMark } from './StatusMark'
import { SessionControls } from './SessionControls'
import { SessionlessLogs } from './SessionlessLogs'
import { SignedOutNote } from './SignedOutNote'
import { SessionTimesEditor } from './SessionTimesEditor'
import { SessionLocationEditor } from '../pages/profile/SessionLocationEditor'
import { TemplateDetail } from './TemplateDetail'
import { NewTemplateModal } from './TemplateForm'
import { TrainingConstraints, TrainingConstraintsSummary } from './TrainingConstraints'
import { trickHref, sessionHref } from '../lib/routes'
import { neutralColor, recordingColor, warningColor } from '../colors'
import { useTranslation } from 'react-i18next'
import { entityName } from '../lib/entityName'
import i18next from 'i18next'

/** Longer trick names are cut short so the quick-log forms line up. */
const SUGGESTION_NAME_LENGTH = 25

/** "a month" for 30 days, "2 weeks" for 14, else "N days": how long a snooze lasts. */
function snoozeLength(days: number): string {
  if (days === 30) return i18next.t('logs.aMonth', 'a month')
  if (days % 7 === 0)
    return days === 7
      ? i18next.t('logs.aWeek', 'a week')
      : i18next.t('logs.valWeeks', '{{val}} weeks', { val: days / 7 })
  return i18next.t('shared.countDays', {
    defaultValue_one: 'a day',
    defaultValue_other: '{{count}} days',
    count: days,
  })
}

/** How many stale tricks the suggestions panel offers at a time. */
const SUGGESTION_COUNT = 3

/**
 * Tricks that haven't been logged in a while, each with an inline
 * quick-log form and a snooze button that hides it for a while (a month
 * by default, set in the user's settings).
 */
function Suggestions({ onLog }: { onLog: (trickId: string) => void }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const constrainedBy = useConstrainedSessionId()
  const query = useQuery(trickQueries.leastRecent(SUGGESTION_COUNT, true, constrainedBy))
  const [snoozed, setSnoozed] = useState<{ trick: Trick; until: string } | null>(null)
  // Only for the snooze length, so only while there is something to snooze.
  const settingsQuery = useQuery({
    ...settingsQueries.current(),
    enabled: (query.data?.length ?? 0) > 0 || snoozed !== null,
  })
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
        <Text size="sm" fw={500}>
          {t('logs.haventPracticedInAWhile', "Haven't practiced in a while")}
        </Text>
        {constrainedBy ? <ConstrainedNote /> : null}
      </Group>
      {/* Rows rather than a fixed table: the name takes what the buttons leave. */}
      <Stack gap={6} maw={640}>
        {suggestions.map((s) => {
          const name = trickLabel(s.trick)
          const short = truncate(name, SUGGESTION_NAME_LENGTH)
          return (
            <Group key={s.trick.id} gap="xs" wrap="nowrap" align="center">
              <Group gap={6} wrap="nowrap" flex={1} miw={0}>
                <Tooltip label={name} disabled={short === name}>
                  <Anchor component={Link} to={trickHref(s.trick.id)} size="sm" truncate>
                    {short}
                  </Anchor>
                </Tooltip>
              </Group>
              <LogTrickButton size="md" trickName={name} onLog={() => onLog(s.trick.id)} />
              <AddToUpNextButton trickId={s.trick.id} trickName={name} compact />
              <Tooltip
                label={t('logs.snoozeHideItHereForLength', 'Snooze: hide it here for {{length}}', {
                  length,
                })}
              >
                <ActionIcon
                  color={neutralColor}
                  aria-label={t('shared.snoozeName', 'Snooze {{name}}', { name })}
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
            {t('logs.trickSnoozedUntil', '{{trick}} snoozed until {{date}}.', {
              trick: trickLabel(snoozed.trick),
              date: new Date(snoozed.until).toLocaleDateString([], { dateStyle: 'medium' }),
            })}
          </Text>
          <Button
            size="compact-xs"
            variant="subtle"
            onClick={() => undo.mutate(snoozed.trick)}
            loading={undo.isPending}
          >
            {t('shared.undo', 'Undo')}
          </Button>
        </Group>
      ) : null}
    </Stack>
  )
}

function SessionLogCount({ sessionId }: { sessionId: string }) {
  const { t } = useTranslation()
  const query = useSessionLogs(sessionId)
  return (
    <Text size="xs" c="dimmed">
      {query.data?.length ?? 0} {lowercaseFirst(t('shared.logs', 'logs'))}
    </Text>
  )
}

/**
 * A running session's state as a small icon, its name in the tooltip and for
 * screen readers. An ended session, the usual kind, shows none.
 */
function SessionStatus({ session }: { session: PracticeSession }) {
  if (session.endedAt) return null
  const [label, Icon, color] = isPaused(session)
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
    {formatSessionDateTime(session.startedAt)}
  </Anchor>
)
const sessionDuration = (session: PracticeSession) =>
  session.endedAt ? formatDuration(practicedSeconds(session)) : '–'

function SessionList() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const sessionsQuery = usePracticeSessions()
  const sessionPins = useQuery({
    ...profileQueries.map(),
    enabled: Boolean(sessionsQuery.data?.length),
  })
  const pinsBySession = new Map(sessionPins.data?.map((pin) => [pin.sessionId, pin]))
  const sessionLocation = (session: PracticeSession) => {
    if (session.location?.trim()) return session.location
    const pin = pinsBySession.get(session.id)
    return pin ? `${pin.latitude.toFixed(4)}, ${pin.longitude.toFixed(4)}` : undefined
  }
  const running = useActiveSession()
  // A forgotten session takes no new logs: it's asked about instead.
  const activeSession = running.forgotten ? null : running.session
  const [endingForgotten, setEndingForgotten] = useState<'end' | 'start' | null>(null)
  // A suggestion's or due trick's log button asks the one log form below to take up its trick.
  const [logRequest, logTrick] = useLogRequest()

  const startMutation = useMutation({
    mutationFn: (id: string) => createPracticeSession(id, new Date().toISOString()),
    onSuccess: (_session, id) => {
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
      <SignedOutNote />
      {running.forgotten && running.session && running.suggestedEnd ? (
        <>
          <Alert
            color={warningColor}
            title={t('logs.aSessionWasNeverEnded', 'A session was never ended')}
          >
            <Group justify="space-between" gap="xs">
              <Text size="sm">
                {t(
                  'logs.sessionStillRunningAfterStart',
                  '{{session}} is still running. Starting a new one asks when it ended.',
                  {
                    session: t('logs.yourSessionFromStarted', 'Your session from {{started}}', {
                      started: formatSessionDateTime(running.session.startedAt),
                    }),
                  },
                )}
              </Text>
              <Button
                size="xs"
                variant="light"
                color={warningColor}
                onClick={() => setEndingForgotten('end')}
              >
                {t('logs.setWhenItEnded', 'Set when it ended')}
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
              endingForgotten === 'start'
                ? t('logs.endItAndStartANewOne', 'End it and start a new one')
                : t('logs.endSession', 'End session')
            }
            onEnded={() => {
              if (endingForgotten === 'start') startMutation.mutate(uuidv7())
            }}
          />
        </>
      ) : null}

      {/* The session itself comes first: starting one, or the running one's controls. */}
      <Group gap="xs">
        {activeSession ? (
          <SessionControls session={activeSession} />
        ) : (
          <Button
            size="xs"
            variant="light"
            leftSection={<PlayIcon size={14} />}
            onClick={start}
            loading={startMutation.isPending}
          >
            {t('shared.startSession', 'Start session')}
          </Button>
        )}
        <AddPastSessionButton />
      </Group>

      <ReviewQueue onLog={logTrick} />

      <Suggestions onLog={logTrick} />

      <Stack gap={4}>
        {/* Into the running session if there is one, else on its own. */}
        <Text size="sm" fw={500}>
          {t('shared.log', 'Log')}
        </Text>
        <LogPracticeForm sessionId={activeSession?.id} prefill={logRequest} />
      </Stack>

      <PracticePlans />

      <PracticeRoutines />

      <Text size="sm" fw={500}>
        {t('shared.sessions', 'Sessions')}
      </Text>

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
                  {[sessionLocation(session), sessionDuration(session)].filter(Boolean).join(' · ')}{' '}
                  ·
                </Text>
                <SessionLogCount sessionId={session.id} />
              </Group>
            </Stack>
          )}
          columns={[
            {
              accessor: 'startedAt',
              title: t('logs.started', 'Started'),
              // A running session's state and an unsent one's mark sit beside
              // its time: most sessions have ended, so a column for them is empty.
              render: (session) => (
                <Group gap={6} wrap="nowrap">
                  {sessionStarted(session)}
                  <SessionStatus session={session} />
                  <UnsyncedMark id={session.id} />
                </Group>
              ),
            },
            {
              accessor: 'location',
              title: t('shared.location', 'Location'),
              render: (s) => sessionLocation(s) ?? '–',
            },
            {
              accessor: 'duration',
              title: t('shared.duration', 'Duration'),
              render: sessionDuration,
            },
            {
              accessor: 'logs',
              title: t('shared.logs', 'Logs'),
              render: (session) => <SessionLogCount sessionId={session.id} />,
            },
          ]}
        />
      ) : (
        <Text size="sm" c="dimmed">
          {t('shared.noEntitiesYet', 'No {{entity}} yet.', { entity: entityName('session', 0) })}
        </Text>
      )}
    </Stack>
  )
}

const logValue = formatLogValue

/** One of a session's logs: when, which trick, what was logged, and a delete button. */
function SessionLogRow({ log, trickName }: { log: PracticeLog; trickName?: string }) {
  const { t } = useTranslation()
  const name = trickName ?? 'view trick'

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
          {log.side ? <HandSideLabel side={log.side} /> : null}
          <UnsyncedMark id={log.id} />
        </Group>
      </Table.Td>
      <Table.Td w={40}>
        <EntityActions
          model={practiceLogModel}
          entity={log}
          label={t('logs.theNameLog', 'the {{name}} log', { name })}
          compact
          deleteNote={() =>
            t('logs.nameLogValueLoggedAtVal', '{{name}}: {{logValue}}, logged at {{val}}.', {
              name,
              logValue: logValue(log),
              val: new Date(log.performedAt).toLocaleTimeString(),
            })
          }
        />
      </Table.Td>
    </Table.Tr>
  )
}

/** Session detail: its logs (linking back to each trick), at /apps/practice-log/sessions/<id>. */
function SessionDetail({ sessionId, onDeleted }: { sessionId: string; onDeleted: () => void }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const sessionsQuery = usePracticeSessions()
  const session = sessionsQuery.data?.find((s) => s.id === sessionId)
  const sessionPin = useQuery({
    ...profileQueries.map(),
    enabled: Boolean(session),
    select: (points) => points.find((point) => point.sessionId === sessionId),
  }).data
  const location = session?.location?.trim()
  const logsQuery = useSessionLogs(sessionId)
  // Owned tricks plus any readable trick the user has logged, so logs
  // against built-in tricks get a name too.
  const tricksQuery = useQuery(trickQueries.leastRecent(ALL_TRICKS_LIMIT))
  const trickNames = new Map((tricksQuery.data ?? []).map((s) => [s.trick.id, trickLabel(s.trick)]))

  const [noteDraft, setNoteDraft] = useState<string | null>(null)
  const noteValue = noteDraft ?? session?.note ?? ''
  const [savingTemplate, setSavingTemplate] = useState(false)
  const [editingTimes, setEditingTimes] = useState(false)
  const [editingLocation, setEditingLocation] = useState(false)
  // A plan entry's log button asks the log form below to take up its trick.
  const [logRequest, logTrick] = useLogRequest()

  const noteMutation = useMutation({
    mutationFn: (note: string) => updatePracticeSession(sessionId, { note }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: practiceQueries.sessions().queryKey }),
  })

  return (
    <Stack gap="sm">
      <Group gap="xs" justify="space-between">
        <Group gap="xs">
          <Title order={4}>
            {session
              ? formatSessionDateTime(session.startedAt)
              : capitalizeFirst(t('shared.session', 'Session'))}
          </Title>
        </Group>
        {session ? (
          <Group gap="xs" wrap="nowrap">
            <SessionControls session={session} />
            <EntityActions
              model={sessionModel}
              entity={session}
              label={t('logs.thisSession', 'this session')}
              // Corrects the start and end, in place on the page.
              onEdit={() => setEditingTimes(true)}
              editInMenu
              // Only an empty session can go, so no practice goes with it.
              deleteBlockedReason={() =>
                (logsQuery.data?.length ?? 1) > 0
                  ? t(
                      'logs.onlyAnEmptySessionCanBeDeletedDeleteIts',
                      'Only an empty session can be deleted: delete its logs first',
                    )
                  : null
              }
              menuItems={() => (
                <>
                  <Menu.Item
                    leftSection={<PlzIcon size={14} />}
                    onClick={() => setEditingLocation(true)}
                  >
                    {sessionPin
                      ? t('shared.editNoun', 'Edit {{noun}}', {
                          noun: lowercaseFirst(t('logs.mapPin', 'Map pin')),
                        })
                      : t('logs.setMapPin', 'Set map pin')}
                  </Menu.Item>
                  <Menu.Item
                    leftSection={<TemplateIcon size={14} />}
                    onClick={() => setSavingTemplate(true)}
                  >
                    {t('shared.saveAsRoutine', 'Save as routine')}
                  </Menu.Item>
                </>
              )}
              deleteNote={() =>
                session.location
                  ? t(
                      'logs.theSessionStartedAtLocationItHasNoLogs',
                      'The session started {{startedAt}} at {{location}}. It has no logs.',
                      {
                        startedAt: formatSessionDateTime(session.startedAt),
                        location: session.location,
                      },
                    )
                  : t(
                      'logs.theSessionStartedAtItHasNoLogs',
                      'The session started {{startedAt}}. It has no logs.',
                      { startedAt: formatSessionDateTime(session.startedAt) },
                    )
              }
              onDeleted={onDeleted}
            />
          </Group>
        ) : null}
      </Group>

      {session ? (
        <Stack gap={4}>
          <SessionTimesEditor
            key={session.updatedAt}
            session={session}
            editing={editingTimes}
            onDone={() => setEditingTimes(false)}
          />
          {!editingTimes && (sessionPin || location || session.mapTag) && (
            <Group gap="xs">
              {sessionPin ? (
                <Button
                  size="compact-sm"
                  variant="subtle"
                  leftSection={<PlzIcon size={14} />}
                  aria-label={
                    location
                      ? t('logs.viewMapPinForLocation', 'View map pin for {{location}}', {
                          location,
                        })
                      : t('logs.viewSessionMapPin', 'View session map pin')
                  }
                  onClick={() => setEditingLocation(true)}
                >
                  {location || t('logs.mapPin', 'Map pin')}
                </Button>
              ) : location ? (
                <Text size="sm" c="dimmed">
                  {location}
                </Text>
              ) : null}
              {session.mapTag && <StatusMark icon={TagIcon}>{session.mapTag}</StatusMark>}
            </Group>
          )}
        </Stack>
      ) : null}

      {editingLocation && (
        <SessionLocationEditor sessionId={sessionId} onClose={() => setEditingLocation(false)} />
      )}

      {/* The plan the session is practising: the same entries it was
          planned with, now reading their progress from the logs. */}
      <Stack gap={4}>
        <Text size="sm" fw={500}>
          {t('logs.plan', 'Plan')}
        </Text>
        <PlanEntries
          sessionId={sessionId}
          live={session !== undefined && session.endedAt === null}
          constraints={session?.constraints}
          onLogTrick={logTrick}
          constraintsControl={
            session && session.endedAt === null ? (
              <TrainingConstraints
                value={session.constraints}
                onSave={async (constraints) => {
                  await setSessionConstraints(session.id, constraints)
                  invalidateConstraints(queryClient)
                }}
              />
            ) : undefined
          }
        />
        {session && session.endedAt !== null ? (
          <TrainingConstraintsSummary value={session.constraints} />
        ) : null}
      </Stack>

      <NewTemplateModal
        opened={savingTemplate}
        onClose={() => setSavingTemplate(false)}
        fromSessionId={sessionId}
        title={t('logs.saveThisSessionAsARoutine', 'Save this session as a routine')}
      />

      <Stack gap={4}>
        <Text size="sm" fw={500}>
          {t('shared.log', 'Log')}
        </Text>
        {session && startedOverADayAgo(session) ? (
          <Alert color={warningColor} p="xs">
            <Text size="xs">
              {session.endedAt
                ? t(
                    'logs.newLogsAddedHereWillBeDatedEndedAtWhen',
                    'New logs added here will be dated {{endedAt}}, when this session ended.',
                    { endedAt: formatSessionDateTime(session.endedAt) },
                  )
                : t(
                    'logs.thisSessionHasBeenOpenForOverADayNewLogs',
                    'This session has been open for over a day. New logs added here will go into it.',
                  )}
            </Text>
          </Alert>
        ) : null}
        {/* Logged after an ended session, a log is dated to its end so it counts on the session's day. */}
        <LogPracticeForm
          sessionId={sessionId}
          performedAt={session?.endedAt ?? undefined}
          prefill={logRequest}
        />
      </Stack>

      <Textarea
        label={t('shared.notes', 'Notes')}
        placeholder={t('logs.howDidItGo', 'How did it go?')}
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
          {t('shared.logs', 'Logs')}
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
            {t('shared.noEntitiesYet', 'No {{entity}} yet.', { entity: entityName('log', 0) })}
          </Text>
        )}
      </Stack>

      {session ? <SessionlessLogs session={session} trickNames={trickNames} /> : null}
    </Stack>
  )
}

function PracticeLogOrSessionDetail() {
  const { sessionId, planId, templateId } = useParams()
  const { leave } = useBackNavigation('/apps/practice-log')
  const legacy = legacyResourceHref(useLocation().search)
  if (legacy) return <Navigate to={legacy} replace />
  if (sessionId) {
    return <SessionDetail key={sessionId} sessionId={sessionId} onDeleted={leave} />
  }
  if (planId) {
    return <PlanDetail key={planId} planId={planId} onDeleted={leave} />
  }
  if (templateId) {
    return <TemplateDetail key={templateId} templateId={templateId} onDeleted={leave} />
  }
  return <SessionList />
}

/**
 * Practice Log mini-app (#87): plans and routines waiting to be
 * practised, the review queue, sessions and their logs, and a
 * suggestions widget for tricks that haven't been logged in a while.
 * Signed out, it is an empty log: the first practice written starts a
 * guest to keep it (#446).
 */
export default function PracticeLogPanel() {
  return <PracticeLogOrSessionDetail />
}
