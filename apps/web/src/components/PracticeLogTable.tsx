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
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { apiUrl } from '../api/client'
import { confirmBest, deletePracticeLog, practiceQueries } from '../api/practice'
import { statsQueries } from '../api/stats'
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
  SmartwatchIcon,
  ValidIcon,
} from '../icons'
import { useIsMobile } from '../hooks/useIsMobile'
import { formatLogValue, formatMetricValue } from '../lib/duration'
import { invalidatePracticeData, invalidateRecording } from '../lib/invalidate'
import { pageCountOf, SERVER_PAGE_SIZES, serverPageSize } from '../lib/paging'
import { sessionHref, trickHref } from '../lib/routes'
import { DeleteConfirmModal } from './DeleteConfirmModal'
import { ErrorAlert } from './ErrorAlert'
import { EditLogModal } from './EditLogModal'
import { HandSideLabel } from './HandSide'
import { PropMark } from './PropPicker'
import { AddPastSessionButton } from './PastSessionModal'
import { MoreActionsMenu } from './MoreActionsMenu'
import { PastLogModal } from './PastLogModal'
import { ResponsiveDataTable } from './ResponsiveDataTable'
import { TablePager } from './TablePager'
import { TrickPreview } from './TrickPreview'
import { Trans, useTranslation } from 'react-i18next'
import { noun } from '../lib/noun'
import { failedText } from '../lib/translationText'

const logWhen = (log: PracticeLog) =>
  new Date(log.performedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })

/** When the log was made: a link to its session, if it has one. */
function LogWhen({ log }: { log: PracticeLog }) {
  const { t } = useTranslation()
  return log.sessionId ? (
    <Tooltip label={t('practice.log.openPracticeSession')}>
      <Anchor component={Link} to={sessionHref(log.sessionId)} size="sm">
        {logWhen(log)}
      </Anchor>
    </Tooltip>
  ) : (
    <Text size="sm">{logWhen(log)}</Text>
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
      {log.prop ? <PropMark prop={log.prop} /> : null}
      <UnconfirmedMark log={log} />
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

/** Says that a watch counted a new best nobody has confirmed; an icon, as the column is narrow. */
function UnconfirmedMark({ log }: { log: PracticeLog }) {
  const { t } = useTranslation()
  return log.bestUnconfirmed ? (
    <Tooltip
      label={`${t('watch.best.unconfirmed')}. ${t('watch.best.explain')}`}
      multiline
      maw={280}
    >
      <Text
        component="span"
        display="inline-flex"
        c="dimmed"
        role="img"
        aria-label={t('watch.best.unconfirmed')}
      >
        <SmartwatchIcon size={14} />
      </Text>
    </Tooltip>
  ) : null
}

/** Correct or delete one log. */
function LogActions({ log, name }: { log: PracticeLog; name?: string }) {
  const { t } = useTranslation()
  const which = name ? t('practice.nameLog', { name }) : t('practice.log.log')
  const queryClient = useQueryClient()
  const [confirming, setConfirming] = useState(false)
  const [editing, setEditing] = useState(false)
  const confirm = useMutation({
    mutationFn: () => confirmBest(log.id),
    onSuccess: () => invalidateRecording(queryClient),
    meta: { errorTitle: failedText('save') },
  })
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
        {log.bestUnconfirmed ? (
          <Menu.Item leftSection={<ValidIcon size={14} />} onClick={() => confirm.mutate()}>
            {t('watch.best.confirm')}
          </Menu.Item>
        ) : null}
        <Menu.Item leftSection={<EditIcon size={14} />} onClick={() => setEditing(true)}>
          {t('common.edit')}
        </Menu.Item>
        <Menu.Item
          {...dangerMenuItemProps}
          leftSection={<DeleteIcon size={14} />}
          onClick={() => setConfirming(true)}
        >
          {t('common.delete')}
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
            {t('practice.log.logged', { log: formatLogValue(log) })} {logWhen(log)}.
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
        {t('practice.addPastLog')}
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
  fetching,
}: {
  logs: PracticeLog[]
  trickName?: (log: PracticeLog) => string
  fetching?: boolean
}) {
  const { t } = useTranslation()
  const isMobile = useIsMobile()
  const columns: DataTableColumn<PracticeLog>[] = [
    {
      accessor: 'performedAt',
      title: t('common.when'),
      noWrap: !isMobile,
      // On a phone the date on one line and the time below it.
      width: isMobile ? 100 : undefined,
      render: (log) => <LogWhen log={log} />,
    },
    ...(trickName
      ? [
          {
            accessor: 'trickId',
            title: noun('trick', 1, 'title'),
            render: (log: PracticeLog) => (
              <TrickPreview trickId={log.trickId}>
                <Anchor component={Link} to={trickHref(log.trickId)} size="sm">
                  {trickName(log)}
                </Anchor>
              </TrickPreview>
            ),
          },
        ]
      : []),
    {
      accessor: 'catches',
      title: <IconTitle label={t('common.catches')} Icon={CatchesIcon} />,
      render: (log) => <LogCatches log={log} />,
    },
    {
      accessor: 'time',
      title: <IconTitle label={t('common.time')} Icon={DurationIcon} />,
      render: (log) => (
        <>
          <Text size="sm">{logTime(log)}</Text>
          {isMobile && logRate(log) ? (
            <Text size="xs" c="dimmed">
              {logRate(log)}/s
            </Text>
          ) : null}
        </>
      ),
    },
    {
      accessor: 'rate',
      // On a phone it stands below the time instead.
      hidden: isMobile,
      title: <IconTitle label={t('practice.log.catchesPerSecond')} Icon={RateIcon} />,
      render: (log) => (
        <Text size="sm" c="dimmed">
          {logRate(log)}
        </Text>
      ),
    },
    {
      accessor: 'actions',
      title: <VisuallyHidden>{t('common.actions')}</VisuallyHidden>,
      width: 44,
      render: (log) => <LogActions log={log} name={trickName?.(log)} />,
    },
  ]
  return (
    <ResponsiveDataTable<PracticeLog>
      records={logs}
      fetching={fetching}
      horizontalSpacing={isMobile ? 6 : undefined}
      columns={columns}
    />
  )
}

/** Every one of the user's practice logs, newest first, a page at a time. */
export function PracticeLogTable({
  page,
  pageSize: chosenSize,
  onPageChange,
  onPageSizeChange,
}: {
  /** From 1. */
  page: number
  pageSize: number
  onPageChange: (page: number) => void
  /** Told a new page size, which also makes the page's number stale. */
  onPageSizeChange: (pageSize: number) => void
}) {
  const { t } = useTranslation()
  const pageSize = serverPageSize(chosenSize)
  const summaryQuery = useQuery(statsQueries.summary())
  const total = summaryQuery.data?.totalLogs
  // Until the count is there, the page asked for is taken at its word.
  const currentPage = total === undefined ? page : Math.min(page, pageCountOf(total, pageSize))
  const logsQuery = useQuery({
    ...practiceQueries.logPage(currentPage, pageSize),
    placeholderData: keepPreviousData,
  })
  // Owned tricks plus any readable trick the user has logged, so logs
  // against built-in tricks get a name too.
  const tricksQuery = useQuery(trickQueries.leastRecent(ALL_TRICKS_LIMIT))
  const tricks = new Map((tricksQuery.data ?? []).map((s) => [s.trick.id, s.trick]))
  const logs = logsQuery.data ?? []
  // Without the count, a full page may have another after it.
  const atLeast =
    (currentPage - 1) * pageSize + Math.max(1, logs.length + (logs.length === pageSize ? 1 : 0))
  const nameOf = (l: PracticeLog) => {
    const trick = tricks.get(l.trickId)
    return trick ? trickLabel(trick, l.prop) : 'Trick'
  }

  if (logsQuery.isLoading) return <Loader />
  return (
    <Stack gap="xs">
      <Group justify="space-between" gap="xs">
        {logs.length > 0 ? (
          <Tooltip label={t('practice.log.logTrick')}>
            <Button
              component="a"
              href={apiUrl('export/practice-logs.csv')}
              download
              variant="subtle"
              size="xs"
              leftSection={<DownloadIcon size={14} />}
            >
              {t('practice.log.exportCSV')}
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
        title={failedText('load', t('practice.log.practiceLogs'))}
      />
      {logs.length > 0 ? (
        <LogsTable logs={logs} trickName={nameOf} fetching={logsQuery.isPlaceholderData} />
      ) : !logsQuery.isError && currentPage === 1 ? (
        <Stack gap={2}>
          <Text size="sm" c="dimmed">
            {t('common.noEntityYet', { entity: noun('log', 0) })}
          </Text>
          <Text size="sm" c="dimmed">
            <Trans
              i18nKey="practice.log.practiceTricks"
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
      {/* Also below a page that failed to load, to leave it. */}
      <TablePager
        total={total ?? atLeast}
        hideCount={total === undefined || logs.length === 0}
        page={currentPage}
        onPageChange={onPageChange}
        pageSize={pageSize}
        pageSizes={SERVER_PAGE_SIZES}
        onPageSizeChange={onPageSizeChange}
      />
    </Stack>
  )
}
