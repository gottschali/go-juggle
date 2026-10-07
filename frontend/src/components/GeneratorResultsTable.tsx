import { Badge, Text } from '@mantine/core'
import { DataTable, type DataTableSortStatus } from 'mantine-datatable'
import { useMemo, useState } from 'react'
import type { GeneratedSiteswap } from '../api/types'
import { applyDirection, compareBy } from '../lib/tableSort'
import { pageSliceOf } from '../lib/paging'
import { SiteswapLink } from './SiteswapLink'
import { neutralColor, yesColor } from '../colors'

interface GeneratorResultsTableProps {
  /** The whole (filtered) result set: the table sorts it, then shows one page. */
  siteswaps: GeneratedSiteswap[]
  page: number
  /** Results per page; 0 shows them all. */
  pageSize: number
  /** Called when the sort changes, since that invalidates the current page. */
  onSortChange?: () => void
}

function YesNo({ value }: { value?: boolean }) {
  return (
    <Badge color={value ? yesColor : neutralColor} variant="light" size="sm">
      {value ? 'Yes' : 'No'}
    </Badge>
  )
}

/**
 * Full-information sortable view of a generate result, mirroring PlzTable's
 * client-sorted DataTable pattern. Every field the /generate response
 * carries (the full siteswap.Siteswap dump, same as the info endpoint) is
 * available here, unlike the compact list view.
 */
export function GeneratorResultsTable({
  siteswaps,
  page,
  pageSize,
  onSortChange,
}: GeneratorResultsTableProps) {
  const [sortStatus, setSortStatus] = useState<DataTableSortStatus<GeneratedSiteswap>>({
    columnAccessor: 'notation',
    direction: 'asc',
  })

  const sorted = useMemo(() => {
    const keys: Record<string, (s: GeneratedSiteswap) => string | number | boolean> = {
      notation: (s) => s.notation,
      props: (s) => s.props ?? 0,
      period: (s) => s.period ?? 0,
      max_height: (s) => s.max_height ?? 0,
      difficulty: (s) => s.difficulty ?? 0,
      is_prime: (s) => Boolean(s.is_prime),
      is_excited: (s) => Boolean(s.is_excited),
      is_single_orbit: (s) => Boolean(s.is_single_orbit),
      multiplex: (s) => s.multiplex ?? 0,
    }
    const key = keys[sortStatus.columnAccessor] ?? keys.notation
    return [...siteswaps].sort((a, b) => applyDirection(compareBy(a, b, key), sortStatus.direction))
  }, [siteswaps, sortStatus])

  const records = useMemo(() => pageSliceOf(sorted, page, pageSize), [sorted, page, pageSize])

  return (
    <DataTable
      idAccessor="notation"
      records={records}
      sortStatus={sortStatus}
      onSortStatusChange={(status) => {
        setSortStatus(status)
        onSortChange?.()
      }}
      withTableBorder
      highlightOnHover
      minHeight={records.length === 0 ? 150 : undefined}
      noRecordsText="No matching siteswaps"
      columns={[
        {
          accessor: 'notation',
          title: 'Notation',
          sortable: true,
          render: (s) => (
            <>
              <SiteswapLink pattern={s.notation} />
              {s.entry || s.exit ? (
                <Text size="xs" c="dimmed">
                  {[s.entry, s.exit].filter(Boolean).join(' … ')}
                </Text>
              ) : null}
            </>
          ),
        },
        { accessor: 'props', title: 'Props', sortable: true, textAlign: 'right' },
        { accessor: 'period', title: 'Period', sortable: true, textAlign: 'right' },
        { accessor: 'max_height', title: 'Max height', sortable: true, textAlign: 'right' },
        {
          accessor: 'difficulty',
          title: 'Difficulty',
          sortable: true,
          textAlign: 'right',
          render: (s) => (typeof s.difficulty === 'number' ? s.difficulty.toFixed(2) : ''),
        },
        {
          accessor: 'is_prime',
          title: 'Prime',
          sortable: true,
          render: (s) => <YesNo value={s.is_prime} />,
        },
        {
          accessor: 'is_excited',
          title: 'Excited',
          sortable: true,
          render: (s) => <YesNo value={s.is_excited} />,
        },
        {
          accessor: 'is_single_orbit',
          title: 'Single orbit',
          sortable: true,
          render: (s) => <YesNo value={s.is_single_orbit} />,
        },
        { accessor: 'multiplex', title: 'Multiplex', sortable: true, textAlign: 'right' },
      ]}
    />
  )
}
