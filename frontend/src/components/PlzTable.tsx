import { Checkbox, Group, Text } from '@mantine/core'
import { DataTable, type DataTableSortStatus } from 'mantine-datatable'
import { useMemo, useState } from 'react'
import { groupBySiteswap, type PlzEntry } from '../lib/plzData'
import { CantonFlag, TownCoat } from './PlzFlags'
import { SiteswapLink } from './SiteswapLink'

export type PlzViewMode = 'plz' | 'siteswap'

interface PlzTableProps {
  entries: PlzEntry[]
  viewMode: PlzViewMode
  isCompleted: (id: string) => boolean
  onToggle: (id: string) => void
}

function compareBy<T>(a: T, b: T, key: (item: T) => string | number | boolean): number {
  const va = key(a)
  const vb = key(b)
  if (typeof va === 'string' && typeof vb === 'string') return va.localeCompare(vb)
  return Number(va) - Number(vb)
}

function applyDirection(order: number, direction: 'asc' | 'desc'): number {
  return direction === 'desc' ? -order : order
}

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

function CompletedCheckbox({
  id,
  label,
  isCompleted,
  onToggle,
}: {
  id: string
  label: string
  isCompleted: (id: string) => boolean
  onToggle: (id: string) => void
}) {
  return (
    <Checkbox
      aria-label={label}
      checked={isCompleted(id)}
      onChange={() => onToggle(id)}
    />
  )
}

function PlzEntriesTable({
  entries,
  isCompleted,
  onToggle,
  compact = false,
}: {
  entries: PlzEntry[]
  isCompleted: (id: string) => boolean
  onToggle: (id: string) => void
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
      completed: (e) => isCompleted(e.plz),
    }
    const key = keys[sortStatus.columnAccessor] ?? keys.plz
    return [...entries].sort((a, b) =>
      applyDirection(compareBy(a, b, key), sortStatus.direction),
    )
  }, [entries, sortStatus, isCompleted])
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
    <DataTable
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
        {
          accessor: 'completed',
          title: 'Completed',
          sortable: true,
          textAlign: 'center',
          render: (entry) => (
            <CompletedCheckbox
              id={entry.plz}
              label={`Completed ${entry.plz}`}
              isCompleted={isCompleted}
              onToggle={onToggle}
            />
          ),
        },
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
  isCompleted,
  onToggle,
}: {
  entries: PlzEntry[]
  isCompleted: (id: string) => boolean
  onToggle: (id: string) => void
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
      done: group.entries.filter((e) => isCompleted(e.plz)).length,
      entries: group.entries,
    }))
    const keys: Record<string, (r: SiteswapGroupRow) => string | number> = {
      siteswap: (r) => r.siteswap,
      balls: (r) => r.balls,
      places: (r) => r.places,
      done: (r) => r.done,
    }
    const key = keys[sortStatus.columnAccessor] ?? keys.siteswap
    return rows.sort((a, b) =>
      applyDirection(compareBy(a, b, key), sortStatus.direction),
    )
  }, [entries, sortStatus, isCompleted])
  const { page, setPage, pageSize, setPageSize } = usePagination(sorted.length)
  const records = sorted.slice((page - 1) * pageSize, page * pageSize)

  return (
    <DataTable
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
        {
          accessor: 'done',
          title: 'Completed',
          sortable: true,
          render: (row) => (
            <Text size="sm">
              {row.done} / {row.places}
            </Text>
          ),
        },
      ]}
      rowExpansion={{
        content: ({ record }) => (
          <PlzEntriesTable
            entries={record.entries}
            isCompleted={isCompleted}
            onToggle={onToggle}
            compact
          />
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
export function PlzTable({ entries, viewMode, isCompleted, onToggle }: PlzTableProps) {
  if (viewMode === 'siteswap') {
    return (
      <SiteswapGroupsTable entries={entries} isCompleted={isCompleted} onToggle={onToggle} />
    )
  }
  return <PlzEntriesTable entries={entries} isCompleted={isCompleted} onToggle={onToggle} />
}
