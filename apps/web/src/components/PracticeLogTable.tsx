import {
  ActionIcon,
  Anchor,
  Button,
  Group,
  Loader,
  Stack,
  Text,
  Tooltip,
  VisuallyHidden,
} from '@mantine/core'
import type { DataTableColumn } from 'mantine-datatable'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { deletePracticeLog, practiceQueries } from '../api/practice'
import { ALL_TRICKS_LIMIT, trickLabel, trickQueries } from '../api/tricks'
import type { PracticeLog } from '../api/types'
import { dangerColor } from '../colors'
import { AddIcon, CatchesIcon, DeleteIcon, DurationIcon, EditIcon, RateIcon } from '../icons'
import { formatLogValue, formatMetricValue } from '../lib/duration'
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

/** A log's catches and time, as many as it measured; null for the one it did not. */
function logReadings(log: PracticeLog): { catches: number | null; seconds: number | null } {
  if (log.metric === 'catches') return { catches: log.maxValue, seconds: log.durationSeconds }
  return { catches: null, seconds: log.maxValue }
}

/** A column named by its icon, the name in the tooltip and for screen readers. */
function IconTitle({ label, Icon }: { label: string; Icon: typeof CatchesIcon }) {
  return (
    <Tooltip label={label}>
      <Text component="span" display="inline-flex" role="img" aria-label={label}>
        <Icon size={14} />
      </Text>
    </Tooltip>
  )
}

function LogCatches({ log }: { log: PracticeLog }) {
  const { catches } = logReadings(log)
  return (
    <Group gap={6} wrap="nowrap">
      <Text size="sm">{catches != null ? formatMetricValue('catches', catches) : '–'}</Text>
      {log.side ? <HandSideBadge side={log.side} /> : null}
    </Group>
  )
}

const logTime = (log: PracticeLog) => {
  const { seconds } = logReadings(log)
  return seconds != null ? formatMetricValue('duration', seconds) : '–'
}

/** Catches per second of a run logged both ways, to two places: "2.84". */
const logRate = (log: PracticeLog) => {
  const { catches, seconds } = logReadings(log)
  return catches != null && seconds ? (catches / seconds).toFixed(2) : ''
}

/** Correct or delete one log. */
function LogActions({ log, name }: { log: PracticeLog; name?: string }) {
  const which = name ? `the ${name} log` : 'this log'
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
        <ActionIcon size="sm" aria-label={`Edit ${which}`} onClick={() => setEditing(true)}>
          <EditIcon size={14} />
        </ActionIcon>
      </Tooltip>
      {editing ? <EditLogModal log={log} opened onClose={() => setEditing(false)} /> : null}
      <ActionIcon
        size="sm"
        color={dangerColor}
        aria-label={`Delete ${which}`}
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
          {name ? `${name}: ` : ''}
          {formatLogValue(log)}, logged {logWhen(log)}.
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

/**
 * A table of practice logs, newest first as given: when, the catches and
 * the time each measured, the catches per second of a run logged both
 * ways, and actions to correct or delete one. With trickName, also which
 * trick, for logs of more than one; a trick's own page leaves it out.
 */
export function LogsTable({
  logs,
  trickName,
}: {
  logs: PracticeLog[]
  trickName?: (log: PracticeLog) => string
}) {
  const columns: DataTableColumn<PracticeLog>[] = [
    {
      accessor: 'performedAt',
      title: 'When',
      noWrap: true,
      render: (log) => <LogWhen log={log} />,
    },
    ...(trickName
      ? [
          {
            accessor: 'trickId',
            title: 'Trick',
            render: (log: PracticeLog) => (
              <Anchor component={Link} to={trickHref(log.trickId)} size="sm">
                {trickName(log)}
              </Anchor>
            ),
          },
        ]
      : []),
    {
      accessor: 'catches',
      title: <IconTitle label="Catches" Icon={CatchesIcon} />,
      render: (log) => <LogCatches log={log} />,
    },
    { accessor: 'time', title: <IconTitle label="Time" Icon={DurationIcon} />, render: logTime },
    {
      accessor: 'rate',
      title: <IconTitle label="Catches per second, for a run logged both ways" Icon={RateIcon} />,
      render: (log) => (
        <Text size="sm" c="dimmed">
          {logRate(log)}
        </Text>
      ),
    },
    {
      accessor: 'actions',
      title: <VisuallyHidden>Actions</VisuallyHidden>,
      width: 76,
      render: (log) => <LogActions log={log} name={trickName?.(log)} />,
    },
  ]
  return (
    <ResponsiveDataTable<PracticeLog>
      records={logs}
      highlightOnHover
      verticalSpacing={4}
      renderCard={(log) => (
        <Stack gap={2}>
          <Group gap="xs" justify="space-between" wrap="nowrap">
            {trickName ? (
              <Anchor component={Link} to={trickHref(log.trickId)} size="sm" fw={500} truncate>
                {trickName(log)}
              </Anchor>
            ) : (
              <LogWhen log={log} />
            )}
            <LogActions log={log} name={trickName?.(log)} />
          </Group>
          <Group gap="xs" justify="space-between" wrap="nowrap">
            {trickName ? <LogWhen log={log} size="xs" /> : <span />}
            <Group gap={6} wrap="nowrap">
              <Text size="sm">{formatLogValue(log)}</Text>
              {log.side ? <HandSideBadge side={log.side} /> : null}
              {logRate(log) ? (
                <Text size="xs" c="dimmed">
                  {logRate(log)}/s
                </Text>
              ) : null}
            </Group>
          </Group>
        </Stack>
      )}
      columns={columns}
    />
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
          <Anchor component={Link} to="/apps/practice-log" inherit>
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
      <LogsTable logs={logs} trickName={nameOf} />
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
