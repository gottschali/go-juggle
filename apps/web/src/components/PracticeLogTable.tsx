import {
  ActionIcon,
  Anchor,
  Button,
  Group,
  Loader,
  Stack,
  Table,
  Text,
  Tooltip,
} from '@mantine/core'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { deletePracticeLog, fetchLeastRecentlyPracticed, fetchLogs } from '../api/practice'
import { trickLabel } from '../api/tricks'
import type { PracticeLog } from '../api/types'
import { dangerColor } from '../colors'
import { AddIcon, DeleteIcon, EditIcon } from '../icons'
import { formatLogValue } from '../lib/duration'
import { invalidatePracticeData } from '../lib/practiceQueries'
import { sessionHref, trickHref } from '../lib/routes'
import { DeleteConfirmModal } from './DeleteConfirmModal'
import { EditLogModal } from './EditLogModal'
import { HandSideBadge } from './HandSide'
import { PastLogModal } from './PastLogModal'

const PAGE_SIZE = 100

function LogTableRow({ log, trickName }: { log: PracticeLog; trickName?: string }) {
  const queryClient = useQueryClient()
  const [confirming, setConfirming] = useState(false)
  const [editing, setEditing] = useState(false)
  const name = trickName ?? 'Trick'
  const when = new Date(log.performedAt).toLocaleString([], {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
  const remove = async () => {
    await deletePracticeLog(log.id)
    if (log.sessionId) queryClient.invalidateQueries({ queryKey: ['session-logs', log.sessionId] })
    queryClient.invalidateQueries({ queryKey: ['all-logs'] })
    invalidatePracticeData(queryClient, log.trickId)
  }
  return (
    <Table.Tr>
      <Table.Td style={{ whiteSpace: 'nowrap' }}>
        {log.sessionId ? (
          <Tooltip label="Open the practice session" openDelay={400}>
            <Anchor component={Link} to={sessionHref(log.sessionId)} size="sm">
              {when}
            </Anchor>
          </Tooltip>
        ) : (
          <Text size="sm">{when}</Text>
        )}
      </Table.Td>
      <Table.Td>
        <Anchor component={Link} to={trickHref(log.trickId)} size="sm">
          {name}
        </Anchor>
      </Table.Td>
      <Table.Td>
        <Group gap={6} wrap="nowrap">
          <Text size="sm">{formatLogValue(log)}</Text>
          {log.side ? <HandSideBadge side={log.side} /> : null}
        </Group>
      </Table.Td>
      <Table.Td w={76}>
        <Tooltip label="Correct this log" openDelay={400}>
          <ActionIcon
            size="sm"
            variant="subtle"
            aria-label={`Edit the ${name} log`}
            onClick={() => setEditing(true)}
          >
            <EditIcon size={14} />
          </ActionIcon>
        </Tooltip>
        {editing ? <EditLogModal log={log} opened onClose={() => setEditing(false)} /> : null}
        <ActionIcon
          size="sm"
          color={dangerColor}
          variant="subtle"
          aria-label={`Delete the ${name} log`}
          onClick={() => setConfirming(true)}
        >
          <DeleteIcon size={14} />
        </ActionIcon>
        <DeleteConfirmModal
          opened={confirming}
          onClose={() => setConfirming(false)}
          what="this log"
          onConfirm={remove}
        >
          <Text size="sm">
            {name}: {formatLogValue(log)}, logged {when}.
          </Text>
        </DeleteConfirmModal>
      </Table.Td>
    </Table.Tr>
  )
}

/** Opens the dated log form: practice from before the account, or a session written down on paper. */
function AddPastLogButton() {
  const [adding, setAdding] = useState(false)
  return (
    <>
      <Button
        size="xs"
        variant="light"
        leftSection={<AddIcon size={14} />}
        onClick={() => setAdding(true)}
      >
        Add a past log
      </Button>
      <PastLogModal opened={adding} onClose={() => setAdding(false)} />
    </>
  )
}

/** Every one of the user's practice logs, newest first, a page at a time. */
export function PracticeLogTable() {
  const logsQuery = useInfiniteQuery({
    queryKey: ['all-logs'],
    queryFn: ({ pageParam }) => fetchLogs(pageParam, PAGE_SIZE),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) =>
      last.length < PAGE_SIZE ? undefined : last[last.length - 1].performedAt,
  })
  // Owned tricks plus any readable trick the user has logged, so logs
  // against built-in tricks get a name too.
  const tricksQuery = useQuery({
    queryKey: ['tricks-least-recent', 500],
    queryFn: () => fetchLeastRecentlyPracticed(500),
  })
  const trickNames = new Map((tricksQuery.data ?? []).map((s) => [s.trick.id, trickLabel(s.trick)]))
  const logs = logsQuery.data?.pages.flat() ?? []

  if (logsQuery.isLoading) return <Loader size="sm" />
  if (logs.length === 0) {
    return (
      <Stack gap="xs" align="flex-start">
        <AddPastLogButton />
        <Text size="sm" c="dimmed">
          No logs yet. Log practice on a trick&apos;s page or in the{' '}
          <Anchor component={Link} to="/apps/practice-log">
            Practice Log
          </Anchor>
          .
        </Text>
      </Stack>
    )
  }
  return (
    <>
      <Group justify="flex-end" mb="xs">
        <AddPastLogButton />
      </Group>
      <Table.ScrollContainer minWidth={420}>
        <Table verticalSpacing={4} highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>When</Table.Th>
              <Table.Th>Trick</Table.Th>
              <Table.Th>Logged</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {logs.map((l) => (
              <LogTableRow key={l.id} log={l} trickName={trickNames.get(l.trickId)} />
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      {logsQuery.hasNextPage ? (
        <Group justify="center" mt="sm">
          <Button
            size="xs"
            variant="light"
            onClick={() => logsQuery.fetchNextPage()}
            loading={logsQuery.isFetchingNextPage}
          >
            Show older logs
          </Button>
        </Group>
      ) : null}
    </>
  )
}
