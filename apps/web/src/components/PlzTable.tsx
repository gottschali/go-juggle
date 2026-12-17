import { Group, Stack, Text } from '@mantine/core'
import type { DataTableSortStatus } from 'mantine-datatable'
import { useMemo, useState } from 'react'
import type { SortStatus } from '../lib/urlState'
import { groupBySiteswap, PLZ_DEFAULT_SORT, type PlzEntry, type PlzViewMode } from '../lib/plzData'
import { applyDirection, compareBy } from '../lib/tableSort'
import type { ChallengeStatus } from '../lib/siteswapChallenge'
import type { SiteswapChallenge } from '../hooks/useSiteswapChallenge'
import { ChallengeStatusCell } from './SiteswapChallenge'
import { CantonFlag, TownCoat } from './PlzFlags'
import { SiteswapLink } from './SiteswapLink'
import { PatternPreview } from './PatternPreview'
import { ResponsiveDataTable } from './ResponsiveDataTable'
import { useTranslation } from 'react-i18next'

export type { PlzViewMode } from '../lib/plzData'

interface PlzTableProps {
  entries: PlzEntry[]
  viewMode: PlzViewMode
  challenge: SiteswapChallenge
  /** Sort and page, which the page keeps (in the URL). */
  view: PlzTableView
  onViewChange: (change: Partial<PlzTableView>) => void
}

/** What the table shows of its rows. */
export interface PlzTableView {
  sort: SortStatus
  /** From 1; past the last page shows the last. */
  page: number
  pageSize: number
}

// Sorting by status puts the done ones first, then the partly done.
const statusRank: Record<ChallengeStatus, number> = { done: 0, partial: 1, open: 2 }

const PAGE_SIZES = [25, 50, 100, 300]
/** Rows per page until one is chosen; rendering all 290 rows at once makes sorting sluggish. */
export const DEFAULT_PLZ_PAGE_SIZE = 50

/** The page shown: filters can shrink the list below it, so clamp instead of resetting. */
const clampPage = (page: number, totalRecords: number, pageSize: number) =>
  Math.min(page, Math.max(1, Math.ceil(totalRecords / pageSize)))

const sortChange = <T,>(status: DataTableSortStatus<T>): SortStatus => ({
  columnAccessor: String(status.columnAccessor),
  direction: status.direction,
})

/** One postal code as a card, for the phone layout of the table. */
function PlzCard({ entry, challenge }: { entry: PlzEntry; challenge: SiteswapChallenge }) {
  const { t } = useTranslation()
  return (
    <Stack gap={4}>
      <Group gap="xs" justify="space-between" wrap="nowrap">
        <Group gap="xs" wrap="nowrap" miw={0}>
          <SiteswapLink pattern={entry.plz} />
          <TownCoat plz={entry.plz} size={18} />
          <Text size="sm" truncate>
            {entry.town}
          </Text>
        </Group>
        {challenge.list ? <ChallengeStatusCell entryKey={entry.plz} challenge={challenge} /> : null}
      </Group>
      <Group gap={6} wrap="nowrap">
        <CantonFlag canton={entry.canton} size={12} />
        <Text size="xs" c="dimmed">
          {t('plz.cantonBallsNormalized', '{{canton}} · {{balls}} balls · normalized', {
            canton: entry.canton,
            balls: entry.balls,
          })}
        </Text>
        <SiteswapLink pattern={entry.siteswap} />
      </Group>
    </Stack>
  )
}

/** One siteswap and the places that share it, as a card. */
function SiteswapGroupCard({
  row,
  withChallenge,
}: {
  row: SiteswapGroupRow
  withChallenge: boolean
}) {
  const { t } = useTranslation()
  return (
    <Stack gap={4}>
      <SiteswapLink pattern={row.siteswap} />
      <Text size="xs" c="dimmed">
        {t('shared.ballsCountPlaces', {
          defaultValue_one: '{{balls}} balls · {{count}} place',
          defaultValue_other: '{{balls}} balls · {{count}} places',
          count: row.places,
          balls: row.balls,
        })}
        {withChallenge
          ? t('plz.donePlacesDone', '· {{done}} / {{places}} done', {
              done: row.done,
              places: row.places,
            })
          : ''}
      </Text>
    </Stack>
  )
}

function PlzEntriesTable({
  entries,
  challenge,
  view,
  onViewChange,
}: {
  entries: PlzEntry[]
  challenge: SiteswapChallenge
  /** The page's sort and page; without it, the compact table of a group's places, sorted on its own. */
  view?: PlzTableView
  onViewChange?: (change: Partial<PlzTableView>) => void
}) {
  const { t } = useTranslation()
  const compact = !view
  const [ownSort, setOwnSort] = useState<SortStatus>(PLZ_DEFAULT_SORT.plz)
  const sortStatus = view?.sort ?? ownSort
  const pageSize = view?.pageSize ?? DEFAULT_PLZ_PAGE_SIZE
  const page = clampPage(view?.page ?? 1, entries.length, pageSize)

  const sorted = useMemo(() => {
    const keys: Record<string, (e: PlzEntry) => string | number | boolean> = {
      plz: (e) => e.plz,
      town: (e) => e.town,
      canton: (e) => e.canton,
      balls: (e) => e.balls,
      siteswap: (e) => e.siteswap,
      status: (e) => statusRank[challenge.status(e.plz)],
    }
    const key = keys[sortStatus.columnAccessor] ?? keys.plz
    return [...entries].sort((a, b) => applyDirection(compareBy(a, b, key), sortStatus.direction))
  }, [entries, sortStatus, challenge])
  const records = compact ? sorted : sorted.slice((page - 1) * pageSize, page * pageSize)
  const paginationProps = compact
    ? {}
    : {
        totalRecords: sorted.length,
        recordsPerPage: pageSize,
        page,
        onPageChange: (p: number) => onViewChange?.({ page: p }),
        recordsPerPageOptions: PAGE_SIZES,
        onRecordsPerPageChange: (size: number) => onViewChange?.({ pageSize: size, page: 1 }),
      }

  return (
    <ResponsiveDataTable<PlzEntry>
      renderCard={(entry) => <PlzCard entry={entry} challenge={challenge} />}
      renderCardAside={(entry) => <PatternPreview pattern={entry.siteswap} />}
      idAccessor="plz"
      records={records}
      sortStatus={sortStatus}
      onSortStatusChange={(status) =>
        view ? onViewChange?.({ sort: sortChange(status) }) : setOwnSort(sortChange(status))
      }
      withTableBorder={!compact}
      highlightOnHover
      minHeight={records.length === 0 ? 150 : undefined}
      noRecordsText={t('plz.noMatchingPostalCodes', 'No matching postal codes')}
      {...paginationProps}
      columns={[
        {
          accessor: 'plz',
          title: t('plz.plz', 'PLZ'),
          sortable: true,
          render: (entry) => <SiteswapLink pattern={entry.plz} />,
        },
        {
          accessor: 'town',
          title: t('plz.town', 'Town'),
          sortable: true,
          render: (entry) => (
            <Group gap="xs" wrap="nowrap">
              <TownCoat plz={entry.plz} size={18} />
              <Text size="sm">{entry.town}</Text>
            </Group>
          ),
        },
        {
          accessor: 'canton',
          title: t('plz.canton', 'Canton'),
          sortable: true,
          render: (entry) => (
            <Group gap="xs" wrap="nowrap">
              <CantonFlag canton={entry.canton} size={14} />
              <Text size="sm">{entry.canton}</Text>
            </Group>
          ),
        },
        {
          accessor: 'balls',
          title: t('shared.balls', 'Balls'),
          sortable: true,
          textAlign: 'right',
        },
        {
          accessor: 'siteswap',
          title: t('shared.normalized', 'Normalized'),
          sortable: true,
          render: (entry) => <SiteswapLink pattern={entry.siteswap} />,
        },
        ...(challenge.list
          ? [
              {
                accessor: 'status',
                title: t('plz.challenge', 'Challenge'),
                sortable: true,
                render: (entry: PlzEntry) => (
                  <ChallengeStatusCell entryKey={entry.plz} challenge={challenge} />
                ),
              },
            ]
          : []),
      ]}
    />
  )
}

interface SiteswapGroupRow {
  siteswap: string
  balls: number
  places: number
  done: number
  entries: PlzEntry[]
}

function SiteswapGroupsTable({
  entries,
  challenge,
  view,
  onViewChange,
}: {
  entries: PlzEntry[]
  challenge: SiteswapChallenge
  view: PlzTableView
  onViewChange: (change: Partial<PlzTableView>) => void
}) {
  const { t } = useTranslation()
  const sortStatus = view.sort

  const sorted = useMemo(() => {
    const rows: SiteswapGroupRow[] = groupBySiteswap(entries).map((group) => ({
      siteswap: group.siteswap,
      balls: group.balls,
      places: group.entries.length,
      done: group.entries.filter((e) => challenge.status(e.plz) === 'done').length,
      entries: group.entries,
    }))
    const keys: Record<string, (r: SiteswapGroupRow) => string | number> = {
      siteswap: (r) => r.siteswap,
      balls: (r) => r.balls,
      places: (r) => r.places,
      done: (r) => r.done,
    }
    const key = keys[sortStatus.columnAccessor] ?? keys.siteswap
    return rows.sort((a, b) => applyDirection(compareBy(a, b, key), sortStatus.direction))
  }, [entries, sortStatus, challenge])
  const { pageSize } = view
  const page = clampPage(view.page, sorted.length, pageSize)
  const records = sorted.slice((page - 1) * pageSize, page * pageSize)

  return (
    <ResponsiveDataTable<SiteswapGroupRow>
      renderCard={(row) => <SiteswapGroupCard row={row} withChallenge={Boolean(challenge.list)} />}
      renderCardAside={(row) => <PatternPreview pattern={row.siteswap} />}
      idAccessor="siteswap"
      records={records}
      sortStatus={sortStatus}
      onSortStatusChange={(status) => onViewChange({ sort: sortChange(status) })}
      withTableBorder
      highlightOnHover
      minHeight={records.length === 0 ? 150 : undefined}
      noRecordsText={t('shared.noMatchingSiteswaps', 'No matching siteswaps')}
      totalRecords={sorted.length}
      recordsPerPage={pageSize}
      page={page}
      onPageChange={(p) => onViewChange({ page: p })}
      recordsPerPageOptions={PAGE_SIZES}
      onRecordsPerPageChange={(size) => onViewChange({ pageSize: size, page: 1 })}
      columns={[
        {
          accessor: 'siteswap',
          title: t('shared.siteswap', 'Siteswap'),
          sortable: true,
          render: (row) => <SiteswapLink pattern={row.siteswap} />,
        },
        {
          accessor: 'balls',
          title: t('shared.balls', 'Balls'),
          sortable: true,
          textAlign: 'right',
        },
        {
          accessor: 'places',
          title: t('plz.places', 'Places'),
          sortable: true,
          textAlign: 'right',
        },
        ...(challenge.list
          ? [
              {
                accessor: 'done',
                title: t('common:done', 'Done'),
                sortable: true,
                render: (row: SiteswapGroupRow) => (
                  <Text size="sm">
                    {row.done} / {row.places}
                  </Text>
                ),
              },
            ]
          : []),
      ]}
      rowExpansion={{
        content: ({ record }) => <PlzEntriesTable entries={record.entries} challenge={challenge} />,
      }}
    />
  )
}

/**
 * The PLZ dataset as a sortable table, either one row per postal code or
 * grouped by normalized siteswap (several PLZ can be rotations of the same
 * pattern; expanding a group lists the places that share it).
 */
export function PlzTable({ entries, viewMode, challenge, view, onViewChange }: PlzTableProps) {
  if (viewMode === 'siteswap') {
    return (
      <SiteswapGroupsTable
        entries={entries}
        challenge={challenge}
        view={view}
        onViewChange={onViewChange}
      />
    )
  }
  return (
    <PlzEntriesTable
      entries={entries}
      challenge={challenge}
      view={view}
      onViewChange={onViewChange}
    />
  )
}
