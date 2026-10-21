import { Group, Stack, Text } from '@mantine/core'
import type { DataTableSortStatus } from 'mantine-datatable'
import { useMemo, useState } from 'react'
import { groupBySiteswap, type PlzEntry } from '../lib/plzData'
import { applyDirection, compareBy } from '../lib/tableSort'
import type { ChallengeStatus } from '../lib/siteswapChallenge'
import type { SiteswapChallenge } from '../hooks/useSiteswapChallenge'
import { ChallengeStatusCell } from './SiteswapChallenge'
import { CantonFlag, TownCoat } from './PlzFlags'
import { SiteswapLink } from './SiteswapLink'
import { PatternPreview } from './PatternPreview'
import { ResponsiveDataTable } from './ResponsiveDataTable'

export type PlzViewMode = 'plz' | 'siteswap'

interface PlzTableProps {
  entries: PlzEntry[]
  viewMode: PlzViewMode
  challenge: SiteswapChallenge
}

// Sorting by status puts the done ones first, then the partly done.
const statusRank: Record<ChallengeStatus, number> = { done: 0, partial: 1, open: 2 }

const PAGE_SIZES = [25, 50, 100, 300]
const DEFAULT_PAGE_SIZE = 50

/** Client-side pagination state; rendering all 290 rows at once makes sorting sluggish. */
function usePagination(totalRecords: number) {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  // filters can shrink the list below the current page, clamp instead of resetting
  const lastPage = Math.max(1, Math.ceil(totalRecords / pageSize))
  return { page: Math.min(page, lastPage), setPage, pageSize, setPageSize }
}

/** One postal code as a card, for the phone layout of the table. */
function PlzCard({ entry, challenge }: { entry: PlzEntry; challenge: SiteswapChallenge }) {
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
          {entry.canton} · {entry.balls} balls · normalized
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
  return (
    <Stack gap={4}>
      <SiteswapLink pattern={row.siteswap} />
      <Text size="xs" c="dimmed">
        {row.balls} balls · {row.places} {row.places === 1 ? 'place' : 'places'}
        {withChallenge ? ` · ${row.done} / ${row.places} done` : ''}
      </Text>
    </Stack>
  )
}

function PlzEntriesTable({
  entries,
  challenge,
  compact = false,
}: {
  entries: PlzEntry[]
  challenge: SiteswapChallenge
  compact?: boolean
}) {
  const [sortStatus, setSortStatus] = useState<DataTableSortStatus<PlzEntry>>({
    columnAccessor: 'plz',
    direction: 'asc',
  })
  const { page, setPage, pageSize, setPageSize } = usePagination(entries.length)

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
        onPageChange: setPage,
        recordsPerPageOptions: PAGE_SIZES,
        onRecordsPerPageChange: setPageSize,
      }

  return (
    <ResponsiveDataTable<PlzEntry>
      renderCard={(entry) => <PlzCard entry={entry} challenge={challenge} />}
      renderCardAside={(entry) => <PatternPreview pattern={entry.siteswap} />}
      idAccessor="plz"
      records={records}
      sortStatus={sortStatus}
      onSortStatusChange={setSortStatus}
      withTableBorder={!compact}
      highlightOnHover
      minHeight={records.length === 0 ? 150 : undefined}
      noRecordsText="No matching postal codes"
      {...paginationProps}
      columns={[
        {
          accessor: 'plz',
          title: 'PLZ',
          sortable: true,
          render: (entry) => <SiteswapLink pattern={entry.plz} />,
        },
        {
          accessor: 'town',
          title: 'Town',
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
          title: 'Canton',
          sortable: true,
          render: (entry) => (
            <Group gap="xs" wrap="nowrap">
              <CantonFlag canton={entry.canton} size={14} />
              <Text size="sm">{entry.canton}</Text>
            </Group>
          ),
        },
        { accessor: 'balls', title: 'Balls', sortable: true, textAlign: 'right' },
        {
          accessor: 'siteswap',
          title: 'Normalized',
          sortable: true,
          render: (entry) => <SiteswapLink pattern={entry.siteswap} />,
        },
        ...(challenge.list
          ? [
              {
                accessor: 'status',
                title: 'Challenge',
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
}: {
  entries: PlzEntry[]
  challenge: SiteswapChallenge
}) {
  const [sortStatus, setSortStatus] = useState<DataTableSortStatus<SiteswapGroupRow>>({
    columnAccessor: 'siteswap',
    direction: 'asc',
  })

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
  const { page, setPage, pageSize, setPageSize } = usePagination(sorted.length)
  const records = sorted.slice((page - 1) * pageSize, page * pageSize)

  return (
    <ResponsiveDataTable<SiteswapGroupRow>
      renderCard={(row) => <SiteswapGroupCard row={row} withChallenge={Boolean(challenge.list)} />}
      renderCardAside={(row) => <PatternPreview pattern={row.siteswap} />}
      idAccessor="siteswap"
      records={records}
      sortStatus={sortStatus}
      onSortStatusChange={setSortStatus}
      withTableBorder
      highlightOnHover
      minHeight={records.length === 0 ? 150 : undefined}
      noRecordsText="No matching siteswaps"
      totalRecords={sorted.length}
      recordsPerPage={pageSize}
      page={page}
      onPageChange={setPage}
      recordsPerPageOptions={PAGE_SIZES}
      onRecordsPerPageChange={setPageSize}
      columns={[
        {
          accessor: 'siteswap',
          title: 'Siteswap',
          sortable: true,
          render: (row) => <SiteswapLink pattern={row.siteswap} />,
        },
        { accessor: 'balls', title: 'Balls', sortable: true, textAlign: 'right' },
        { accessor: 'places', title: 'Places', sortable: true, textAlign: 'right' },
        ...(challenge.list
          ? [
              {
                accessor: 'done',
                title: 'Done',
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
        content: ({ record }) => (
          <PlzEntriesTable entries={record.entries} challenge={challenge} compact />
        ),
      }}
    />
  )
}

/**
 * The PLZ dataset as a sortable table, either one row per postal code or
 * grouped by normalized siteswap (several PLZ can be rotations of the same
 * pattern; expanding a group lists the places that share it).
 */
export function PlzTable({ entries, viewMode, challenge }: PlzTableProps) {
  if (viewMode === 'siteswap') {
    return <SiteswapGroupsTable entries={entries} challenge={challenge} />
  }
  return <PlzEntriesTable entries={entries} challenge={challenge} />
}
