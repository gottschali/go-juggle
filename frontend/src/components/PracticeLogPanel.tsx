import { ActionIcon, Badge, Button, Group, Stack, Table, Text, TextInput, Title } from '@mantine/core'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/icons/ArrowLeft'
import { ClockIcon } from '@phosphor-icons/react/dist/icons/Clock'
import { PlusIcon } from '@phosphor-icons/react/dist/icons/Plus'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  createPracticeSession,
  endPracticeSession,
  fetchLeastRecentlyPracticed,
  fetchPracticeSessions,
  fetchSessionLogs,
} from '../api/practice'
import type { PracticeSession } from '../api/types'
import { uuidv7 } from '../lib/uuid'
import { LogPracticeForm } from './LogPracticeForm'
import { RequireSession } from './RequireSession'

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
          <Text size="sm" w={140} truncate>
            {s.trick.name ?? '(unnamed)'}
          </Text>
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
      <Table.Td>
        <SessionLogCount sessionId={session.id} />
      </Table.Td>
    </Table.Tr>
  )
}

function SessionList() {
  const queryClient = useQueryClient()
  const [location, setLocation] = useState('')
  const sessionsQuery = useQuery({ queryKey: ['practice-sessions'], queryFn: fetchPracticeSessions })

  const startMutation = useMutation({
    mutationFn: () => createPracticeSession(uuidv7(), new Date().toISOString(), location || undefined),
    onSuccess: () => {
      setLocation('')
      queryClient.invalidateQueries({ queryKey: ['practice-sessions'] })
    },
  })

  return (
    <Stack gap="sm">
      <Title order={4}>Practice Log</Title>

      <Suggestions />

      <Stack gap={4}>
        <Text size="sm" fw={500}>
          Log without a session
        </Text>
        <LogPracticeForm />
      </Stack>

      <Group justify="space-between" align="flex-end">
        <Text size="sm" fw={500}>
          Sessions
        </Text>
        <Group gap="xs" wrap="nowrap">
          <TextInput
            size="xs"
            placeholder="Location (optional)"
            value={location}
            onChange={(e) => setLocation(e.currentTarget.value)}
            w={160}
          />
          <Button size="xs" leftSection={<PlusIcon size={14} />} onClick={() => startMutation.mutate()} loading={startMutation.isPending}>
            Start session
          </Button>
        </Group>
      </Group>

      {sessionsQuery.data && sessionsQuery.data.length > 0 ? (
        <Table verticalSpacing="xs">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Started</Table.Th>
              <Table.Th>Status</Table.Th>
              <Table.Th>Location</Table.Th>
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

  const endMutation = useMutation({
    mutationFn: () => endPracticeSession(sessionId, new Date().toISOString()),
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
          <Button size="xs" variant="light" onClick={() => endMutation.mutate()} loading={endMutation.isPending}>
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
                {l.metric === 'qualify' ? (l.successes ? 'Qualified' : 'Missed') : `${l.metric}: ${l.maxValue}`}
              </Text>
              <Link to={`/apps/tricks?trick=${l.trickId}`}>
                <Text size="xs" c="blue">
                  view trick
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
