import { ActionIcon, Badge, Button, Group, Stack, Table, Text, Textarea, TextInput, Title } from '@mantine/core'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/icons/ArrowLeft'
import { ClockIcon } from '@phosphor-icons/react/dist/icons/Clock'
import { PlayIcon } from '@phosphor-icons/react/dist/icons/Play'
import { StopIcon } from '@phosphor-icons/react/dist/icons/Stop'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  createPracticeSession,
  endPracticeSession,
  fetchLeastRecentlyPracticed,
  fetchPracticeSessions,
  fetchSessionLogs,
  updatePracticeSession,
} from '../api/practice'
import { trickLabel } from '../api/tricks'
import type { PracticeSession } from '../api/types'
import { uuidv7 } from '../lib/uuid'
import { LogPracticeForm } from './LogPracticeForm'
import { RequireSession } from './RequireSession'

function formatDuration(startedAt: string, endedAt: string): string {
  const totalMinutes = Math.max(0, Math.round((new Date(endedAt).getTime() - new Date(startedAt).getTime()) / 60000))
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`
}

/** Tricks that haven't been logged in a while, each with an inline quick-log form. */
function Suggestions() {
  const query = useQuery({ queryKey: ['least-recent'], queryFn: () => fetchLeastRecentlyPracticed(3) })
  const suggestions = query.data ?? []
  if (suggestions.length === 0) return null

  return (
    <Stack gap={4}>
      <Group gap={4}>
        <ClockIcon size={14} />
        <Text size="sm" fw={500}>
          Haven't practiced in a while
        </Text>
      </Group>
      {suggestions.map((s) => (
        <Group key={s.trick.id} gap="xs" wrap="nowrap" align="flex-start">
          <Link to={`/apps/tricks?trick=${s.trick.id}`} style={{ width: 140 }}>
            <Text size="sm" truncate>
              {trickLabel(s.trick)}
            </Text>
          </Link>
          <LogPracticeForm trickId={s.trick.id} />
        </Group>
      ))}
    </Stack>
  )
}

function SessionLogCount({ sessionId }: { sessionId: string }) {
  const query = useQuery({ queryKey: ['session-logs', sessionId], queryFn: () => fetchSessionLogs(sessionId) })
  return <Text size="xs" c="dimmed">{query.data?.length ?? 0} logs</Text>
}

function SessionRow({ session }: { session: PracticeSession }) {
  return (
    <Table.Tr>
      <Table.Td>
        <Link to={`?session=${session.id}`}>{new Date(session.startedAt).toLocaleString()}</Link>
      </Table.Td>
      <Table.Td>{session.endedAt ? 'ended' : <Badge size="xs">ongoing</Badge>}</Table.Td>
      <Table.Td>{session.location ?? 'no location'}</Table.Td>
      <Table.Td>{session.endedAt ? formatDuration(session.startedAt, session.endedAt) : '–'}</Table.Td>
      <Table.Td>
        <SessionLogCount sessionId={session.id} />
      </Table.Td>
    </Table.Tr>
  )
}

function SessionList() {
  const queryClient = useQueryClient()
  const setSearchParams = useSearchParams()[1]
  const [location, setLocation] = useState('')
  const sessionsQuery = useQuery({ queryKey: ['practice-sessions'], queryFn: fetchPracticeSessions })
  const activeSession = sessionsQuery.data?.find((s) => !s.endedAt)

  const startMutation = useMutation({
    mutationFn: (id: string) => createPracticeSession(id, new Date().toISOString(), location || undefined),
    onSuccess: (_session, id) => {
      setLocation('')
      queryClient.invalidateQueries({ queryKey: ['practice-sessions'] })
      setSearchParams({ session: id })
    },
  })

  const endActiveMutation = useMutation({
    mutationFn: (id: string) => endPracticeSession(id, new Date().toISOString()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['practice-sessions'] }),
  })

  return (
    <Stack gap="sm">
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
            <Button
              size="xs"
              color="red"
              variant="light"
              leftSection={<StopIcon size={14} />}
              onClick={() => endActiveMutation.mutate(activeSession.id)}
              loading={endActiveMutation.isPending}
            >
              End session
            </Button>
          ) : (
            <>
              <TextInput
                size="xs"
                placeholder="Location (optional)"
                value={location}
                onChange={(e) => setLocation(e.currentTarget.value)}
                w={160}
              />
              <Button
                size="xs"
                leftSection={<PlayIcon size={14} />}
                onClick={() => startMutation.mutate(uuidv7())}
                loading={startMutation.isPending}
              >
                Start session
              </Button>
            </>
          )}
        </Group>
      </Group>

      {sessionsQuery.data && sessionsQuery.data.length > 0 ? (
        <Table verticalSpacing="xs">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Started</Table.Th>
              <Table.Th>Status</Table.Th>
              <Table.Th>Location</Table.Th>
              <Table.Th>Duration</Table.Th>
              <Table.Th>Logs</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {sessionsQuery.data.map((s) => (
              <SessionRow key={s.id} session={s} />
            ))}
          </Table.Tbody>
        </Table>
      ) : (
        <Text size="sm" c="dimmed">
          No sessions yet.
        </Text>
      )}
    </Stack>
  )
}

/** Session detail: its logs (linking back to each trick), reached via ?session=<id>. */
function SessionDetail({ sessionId, onBack }: { sessionId: string; onBack: () => void }) {
  const queryClient = useQueryClient()
  const sessionsQuery = useQuery({ queryKey: ['practice-sessions'], queryFn: fetchPracticeSessions })
  const session = sessionsQuery.data?.find((s) => s.id === sessionId)
  const logsQuery = useQuery({ queryKey: ['session-logs', sessionId], queryFn: () => fetchSessionLogs(sessionId) })
  // Owned tricks plus any readable trick the user has logged, so logs
  // against built-in tricks get a name too.
  const tricksQuery = useQuery({ queryKey: ['tricks-least-recent', 500], queryFn: () => fetchLeastRecentlyPracticed(500) })
  const trickNames = new Map((tricksQuery.data ?? []).map((s) => [s.trick.id, trickLabel(s.trick)]))

  const [noteDraft, setNoteDraft] = useState<string | null>(null)
  const noteValue = noteDraft ?? session?.note ?? ''

  const endMutation = useMutation({
    mutationFn: () => endPracticeSession(sessionId, new Date().toISOString()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['practice-sessions'] }),
  })

  const noteMutation = useMutation({
    mutationFn: (note: string) => updatePracticeSession(sessionId, { note }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['practice-sessions'] }),
  })

  return (
    <Stack gap="sm">
      <Group gap="xs" justify="space-between">
        <Group gap="xs">
          <ActionIcon variant="subtle" aria-label="Back to sessions" onClick={onBack}>
            <ArrowLeftIcon size={16} />
          </ActionIcon>
          <Title order={4}>{session ? new Date(session.startedAt).toLocaleString() : 'Session'}</Title>
        </Group>
        {session && !session.endedAt ? (
          <Button
            size="xs"
            variant="light"
            color="red"
            leftSection={<StopIcon size={14} />}
            onClick={() => endMutation.mutate()}
            loading={endMutation.isPending}
          >
            End session
          </Button>
        ) : null}
      </Group>

      <Stack gap={4}>
        <Text size="sm" fw={500}>
          Log practice
        </Text>
        <LogPracticeForm sessionId={sessionId} />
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
          logsQuery.data.map((l) => (
            <Group key={l.id} gap="xs" wrap="nowrap">
              <Text size="xs" c="dimmed" w={70}>
                {new Date(l.performedAt).toLocaleTimeString()}
              </Text>
              <Text size="sm">
                {`${l.metric}: ${l.maxValue}`}
              </Text>
              <Link to={`/apps/tricks?trick=${l.trickId}`}>
                <Text size="xs" c="blue">
                  {trickNames.get(l.trickId) ?? 'view trick'}
                </Text>
              </Link>
            </Group>
          ))
        ) : (
          <Text size="xs" c="dimmed">
            No logs yet.
          </Text>
        )}
      </Stack>
    </Stack>
  )
}

function PracticeLogOrSessionDetail() {
  const [searchParams, setSearchParams] = useSearchParams()
  const sessionId = searchParams.get('session')
  if (sessionId) {
    return <SessionDetail sessionId={sessionId} onBack={() => setSearchParams({})} />
  }
  return <SessionList />
}

/**
 * Practice Log mini-app (#87): sessions, per-session logs, and a
 * suggestions widget for tricks that haven't been logged in a while.
 * Gated on a session: shows the dev login form until one exists.
 */
export function PracticeLogPanel() {
  return (
    <RequireSession>
      <PracticeLogOrSessionDetail />
    </RequireSession>
  )
}
