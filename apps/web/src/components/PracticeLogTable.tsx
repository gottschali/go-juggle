import { ActionIcon, Anchor, Button, Group, Loader, Stack, Text, Tooltip } from '@mantine/core'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { deletePracticeLog, practiceQueries } from '../api/practice'
import { ALL_TRICKS_LIMIT, trickLabel, trickQueries } from '../api/tricks'
import type { PracticeLog } from '../api/types'
import { dangerColor } from '../colors'
import { AddIcon, DeleteIcon, EditIcon } from '../icons'
import { formatLogValue } from '../lib/duration'
import { invalidatePracticeData } from '../lib/invalidate'
import { sessionHref, trickHref } from '../lib/routes'
import { DeleteConfirmModal } from './DeleteConfirmModal'
import { EditLogModal } from './EditLogModal'
import { HandSideBadge } from './HandSide'
import { PastLogModal } from './PastLogModal'
import { ResponsiveDataTable } from './ResponsiveDataTable'

const PAGE_SIZE = 100

const logWhen = (log: PracticeLog) =>
  new Date(log.performedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })

/** When the log was made: a link to its session, if it has one. */
function LogWhen({ log, size = 'sm' }: { log: PracticeLog; size?: 'xs' | 'sm' }) {
  return log.sessionId ? (
    <Tooltip label="Open the practice session">
      <Anchor component={Link} to={sessionHref(log.sessionId)} size={size}>
        {logWhen(log)}
      </Anchor>
    </Tooltip>
  ) : (
    <Text size={size} c={size === 'xs' ? 'dimmed' : undefined}>
      {logWhen(log)}
    </Text>
  )
}

function LogValue({ log }: { log: PracticeLog }) {
  return (
    <Group gap={6} wrap="nowrap">
      <Text size="sm">{formatLogValue(log)}</Text>
      {log.side ? <HandSideBadge side={log.side} /> : null}
    </Group>
  )
}

/** Correct or delete one log. */
function LogActions({ log, name }: { log: PracticeLog; name: string }) {
  const queryClient = useQueryClient()
  const [confirming, setConfirming] = useState(false)
  const [editing, setEditing] = useState(false)
  const remove = async () => {
    await deletePracticeLog(log.id)
    if (log.sessionId)
      queryClient.invalidateQueries({
        queryKey: practiceQueries.sessionLogs(log.sessionId).queryKey,
      })
    queryClient.invalidateQueries({ queryKey: practiceQueries.allLogs() })
    invalidatePracticeData(queryClient, log.trickId)
  }
  return (
    <Group gap={0} wrap="nowrap">
      <Tooltip label="Correct this log">
        <ActionIcon size="sm" aria-label={`Edit the ${name} log`} onClick={() => setEditing(true)}>
          <EditIcon size={14} />
        </ActionIcon>
      </Tooltip>
      {editing ? <EditLogModal log={log} opened onClose={() => setEditing(false)} /> : null}
      <ActionIcon
        size="sm"
        color={dangerColor}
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
          {name}: {formatLogValue(log)}, logged {logWhen(log)}.
        </Text>
      </DeleteConfirmModal>
    </Group>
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
  const logsQuery = useInfiniteQuery(practiceQueries.logFeed(PAGE_SIZE))
  // Owned tricks plus any readable trick the user has logged, so logs
  // against built-in tricks get a name too.
  const tricksQuery = useQuery(trickQueries.leastRecent(ALL_TRICKS_LIMIT))
  const trickNames = new Map((tricksQuery.data ?? []).map((s) => [s.trick.id, trickLabel(s.trick)]))
  const logs = logsQuery.data?.pages.flat() ?? []
  const nameOf = (l: PracticeLog) => trickNames.get(l.trickId) ?? 'Trick'

  if (logsQuery.isLoading) return <Loader />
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
      <ResponsiveDataTable<PracticeLog>
        records={logs}
        highlightOnHover
        verticalSpacing={4}
        renderCard={(log) => (
          <Stack gap={2}>
            <Group gap="xs" justify="space-between" wrap="nowrap">
              <Anchor component={Link} to={trickHref(log.trickId)} size="sm" fw={500} truncate>
                {nameOf(log)}
              </Anchor>
              <LogActions log={log} name={nameOf(log)} />
            </Group>
            <Group gap="xs" justify="space-between" wrap="nowrap">
              <LogWhen log={log} size="xs" />
              <LogValue log={log} />
            </Group>
          </Stack>
        )}
        columns={[
          {
            accessor: 'performedAt',
            title: 'When',
            noWrap: true,
            render: (log) => <LogWhen log={log} />,
          },
          {
            accessor: 'trickId',
            title: 'Trick',
            render: (log) => (
              <Anchor component={Link} to={trickHref(log.trickId)} size="sm">
                {nameOf(log)}
              </Anchor>
            ),
          },
          { accessor: 'value', title: 'Logged', render: (log) => <LogValue log={log} /> },
          {
            accessor: 'actions',
            title: '',
            width: 76,
            render: (log) => <LogActions log={log} name={nameOf(log)} />,
          },
        ]}
      />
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
