import {
  Anchor,
  Button,
  Group,
  Loader,
  Menu,
  Stack,
  Text,
  Tooltip,
  VisuallyHidden,
} from '@mantine/core'
import type { DataTableColumn } from 'mantine-datatable'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { apiUrl } from '../api/client'
import { deletePracticeLog, practiceQueries } from '../api/practice'
import { ALL_TRICKS_LIMIT, trickLabel, trickQueries } from '../api/tricks'
import type { PracticeLog } from '../api/types'
import { dangerMenuItemProps } from '../colors'
import {
  AddIcon,
  CatchesIcon,
  DeleteIcon,
  DownloadIcon,
  DurationIcon,
  EditIcon,
  RateIcon,
} from '../icons'
import { formatLogValue, formatMetricValue } from '../lib/duration'
import { invalidatePracticeData } from '../lib/invalidate'
import { sessionHref, trickHref } from '../lib/routes'
import { DeleteConfirmModal } from './DeleteConfirmModal'
import { ErrorAlert } from './ErrorAlert'
import { EditLogModal } from './EditLogModal'
import { HandSideLabel } from './HandSide'
import { AddPastSessionButton } from './PastSessionModal'
import { MoreActionsMenu } from './MoreActionsMenu'
import { PastLogModal } from './PastLogModal'
import { ResponsiveDataTable } from './ResponsiveDataTable'
import { Trans, useTranslation } from 'react-i18next'
import { entityName } from '../lib/entityName'

const PAGE_SIZE = 100

const logWhen = (log: PracticeLog) =>
  new Date(log.performedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })

/** When the log was made: a link to its session, if it has one. */
function LogWhen({ log, size = 'sm' }: { log: PracticeLog; size?: 'xs' | 'sm' }) {
  const { t } = useTranslation()
  return log.sessionId ? (
    <Tooltip label={t('logs.openThePracticeSession', 'Open the practice session')}>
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
      {log.side ? <HandSideLabel side={log.side} /> : null}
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
  const { t } = useTranslation()
  const which = name
    ? t('logs.theNameLog', 'the {{name}} log', { name })
    : t('logs.thisLog', 'this log')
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
    <>
      <MoreActionsMenu label={which} compact>
        <Menu.Item leftSection={<EditIcon size={14} />} onClick={() => setEditing(true)}>
          {t('common:edit', 'Edit')}
        </Menu.Item>
        <Menu.Item
          {...dangerMenuItemProps}
          leftSection={<DeleteIcon size={14} />}
          onClick={() => setConfirming(true)}
        >
          {t('common:delete', 'Delete')}
        </Menu.Item>
      </MoreActionsMenu>
      {editing && <EditLogModal log={log} opened onClose={() => setEditing(false)} />}
      {confirming && (
        <DeleteConfirmModal
          opened
          onClose={() => setConfirming(false)}
          what="this log"
          onConfirm={remove}
        >
          <Text size="sm">
            {name ? `${name}: ` : ''}
            {t('logs.logLogged', '{{log}}, logged', { log: formatLogValue(log) })} {logWhen(log)}.
          </Text>
        </DeleteConfirmModal>
      )}
    </>
  )
}

/** Opens the dated log form: practice from before the account, or a session written down on paper. */
function AddPastLogButton() {
  const { t } = useTranslation()
  const [adding, setAdding] = useState(false)
  return (
    <>
      <Button
        size="xs"
        variant="light"
        leftSection={<AddIcon size={14} />}
        onClick={() => setAdding(true)}
      >
        {t('logs.addAPastLog', 'Add a past log')}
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
  const { t } = useTranslation()
  const columns: DataTableColumn<PracticeLog>[] = [
    {
      accessor: 'performedAt',
      title: t('shared.when', 'When'),
      noWrap: true,
      render: (log) => <LogWhen log={log} />,
    },
    ...(trickName
      ? [
          {
            accessor: 'trickId',
            title: t('shared.trick', 'Trick'),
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
      title: <IconTitle label={t('shared.catchesLabel', 'Catches')} Icon={CatchesIcon} />,
      render: (log) => <LogCatches log={log} />,
    },
    {
      accessor: 'time',
      title: <IconTitle label={t('shared.time', 'Time')} Icon={DurationIcon} />,
      render: logTime,
    },
    {
      accessor: 'rate',
      title: (
        <IconTitle
          label={t(
            'logs.catchesPerSecondForARunLoggedBothWays',
            'Catches per second, for a run logged both ways',
          )}
          Icon={RateIcon}
        />
      ),
      render: (log) => (
        <Text size="sm" c="dimmed">
          {logRate(log)}
        </Text>
      ),
    },
    {
      accessor: 'actions',
      title: <VisuallyHidden>{t('common:actions', 'Actions')}</VisuallyHidden>,
      width: 44,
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
              {log.side ? <HandSideLabel side={log.side} /> : null}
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
  const { t } = useTranslation()
  const logsQuery = useInfiniteQuery(practiceQueries.logFeed(PAGE_SIZE))
  // Owned tricks plus any readable trick the user has logged, so logs
  // against built-in tricks get a name too.
  const tricksQuery = useQuery(trickQueries.leastRecent(ALL_TRICKS_LIMIT))
  const trickNames = new Map((tricksQuery.data ?? []).map((s) => [s.trick.id, trickLabel(s.trick)]))
  const [page, setPage] = useState(0)
  const pages = logsQuery.data?.pages ?? []
  const currentPage = Math.min(page, Math.max(0, pages.length - 1))
  const logs = pages[currentPage]?.slice(0, PAGE_SIZE) ?? []
  const nameOf = (l: PracticeLog) => trickNames.get(l.trickId) ?? 'Trick'
  const hasOlder = currentPage < pages.length - 1 || logsQuery.hasNextPage
  const older = async () => {
    if (currentPage < pages.length - 1) {
      setPage(currentPage + 1)
      return
    }
    const next = await logsQuery.fetchNextPage()
    if (!next.isError && (next.data?.pages.length ?? 0) > currentPage + 1) {
      setPage(currentPage + 1)
    }
  }

  if (logsQuery.isLoading) return <Loader />
  return (
    <Stack gap="xs">
      <Group justify="space-between" gap="xs">
        {logs.length > 0 ? (
          <Tooltip
            label={t(
              'logs.everyPracticeLogWithItsTrickAndSessionAs',
              'Every practice log, with its trick and session, as a spreadsheet',
            )}
          >
            <Button
              component="a"
              href={apiUrl('export/practice-logs.csv')}
              download
              variant="subtle"
              size="xs"
              leftSection={<DownloadIcon size={14} />}
            >
              {t('logs.exportCsv', 'Export CSV')}
            </Button>
          </Tooltip>
        ) : (
          <span />
        )}
        <Group gap="xs">
          <AddPastSessionButton />
          <AddPastLogButton />
        </Group>
      </Group>
      <ErrorAlert
        error={logsQuery.error}
        title={t('logs.couldNotLoadPracticeLogs', 'Could not load practice logs')}
      />
      {logs.length > 0 ? (
        <LogsTable logs={logs} trickName={nameOf} />
      ) : !logsQuery.isError ? (
        <Stack gap={2}>
          <Text size="sm" c="dimmed">
            {t('shared.noEntitiesYet', 'No {{entity}} yet.', { entity: entityName('log', 0) })}
          </Text>
          <Text size="sm" c="dimmed">
            <Trans
              i18nKey="logs.logPracticeOnTrickOrPracticeLog"
              components={{
                practiceLog: (
                  <Anchor component={Link} to="/apps/practice-log" inherit>
                    {' '}
                  </Anchor>
                ),
              }}
            />
          </Text>
        </Stack>
      ) : null}
      {(currentPage > 0 || hasOlder) && (
        <Group justify="center">
          {currentPage > 0 && (
            <Button size="xs" variant="light" onClick={() => setPage(currentPage - 1)}>
              {t('logs.showNewerLogs', 'Show newer logs')}
            </Button>
          )}
          {hasOlder && (
            <Button
              size="xs"
              variant="light"
              onClick={older}
              loading={logsQuery.isFetchingNextPage}
            >
              {t('logs.showOlderLogs', 'Show older logs')}
            </Button>
          )}
        </Group>
      )}
    </Stack>
  )
}
