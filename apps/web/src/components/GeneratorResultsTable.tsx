import { Text } from '@mantine/core'
import type { SortStatus } from '../lib/urlState'
import {
  useDataTableColumns,
  type DataTableColumn,
  type DataTableSortStatus,
} from 'mantine-datatable'
import { useMemo } from 'react'
import type { GeneratedSiteswap } from '../api/types'
import { formatPassingInterface } from '../lib/passingInterface'
import { applyDirection, compareBy } from '../lib/tableSort'
import { pageSliceOf } from '../lib/paging'
import { SiteswapLink } from './SiteswapLink'
import { Term } from './Term'
import { ResponsiveDataTable } from './ResponsiveDataTable'
import { YesNo } from './YesNo'
import { useTranslation, Trans } from 'react-i18next'
import i18next from 'i18next'
import { noun } from '../lib/noun'

interface GeneratorResultsTableProps {
  /** The whole (filtered) result set: the table sorts it, then shows one page. */
  siteswaps: GeneratedSiteswap[]
  page: number
  /** Results per page; 0 shows them all. */
  pageSize: number
  /** The column sorted by, or none ('') for the generated order; the page keeps it, in the URL. */
  sort: SortStatus
  /** Called when the sort changes, which also invalidates the current page. */
  onSortChange: (sort: SortStatus) => void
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
  sort: sortStatus,
  onSortChange,
}: GeneratorResultsTableProps) {
  const { t } = useTranslation()
  const sorted = useMemo(() => {
    const keys: Partial<Record<string, (s: GeneratedSiteswap) => string | number | boolean>> = {
      notation: (s) => s.notation,
      props: (s) => s.props ?? 0,
      period: (s) => s.period ?? 0,
      max_height: (s) => s.max_height ?? 0,
      difficulty: (s) => s.difficulty ?? 0,
      is_prime: (s) => Boolean(s.is_prime),
      is_excited: (s) => Boolean(s.is_excited),
      is_single_orbit: (s) => Boolean(s.is_single_orbit),
      multiplex: (s) => s.multiplex ?? 0,
      passing_interface: (s) => s.passing_interface ?? '',
    }
    const key = keys[sortStatus.columnAccessor]
    if (!key) return siteswaps
    return siteswaps.toSorted((a, b) => applyDirection(compareBy(a, b, key), sortStatus.direction))
  }, [siteswaps, sortStatus])

  const records = useMemo(() => pageSliceOf(sorted, page, pageSize), [sorted, page, pageSize])
  // Hidden columns, shown from the header's context menu, are remembered.
  const { effectiveColumns } = useDataTableColumns<GeneratedSiteswap>({
    key: COLUMNS_KEY,
    columns: COLUMNS,
  })

  return (
    <ResponsiveDataTable<GeneratedSiteswap>
      idAccessor="notation"
      records={records}
      sortStatus={sortStatus}
      onSortStatusChange={(status: DataTableSortStatus<GeneratedSiteswap>) =>
        onSortChange({ columnAccessor: String(status.columnAccessor), direction: status.direction })
      }
      minHeight={records.length === 0 ? 150 : undefined}
      noRecordsText={t('common.noMatchingSiteswaps')}
      storeColumnsKey={COLUMNS_KEY}
      columns={effectiveColumns}
    />
  )
}

const COLUMNS_KEY = 'generator-results'

const COLUMNS: DataTableColumn<GeneratedSiteswap>[] = [
  {
    accessor: 'notation',
    get title() {
      return i18next.t('common.notation')
    },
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
  {
    accessor: 'props',
    get title() {
      return noun('prop', 2, 'title')
    },
    sortable: true,
    textAlign: 'right',
  },
  {
    accessor: 'period',
    title: (
      <Term link={false} id="period">
        <Trans i18nKey="common.period" />
      </Term>
    ),
    sortable: true,
    textAlign: 'right',
  },
  {
    accessor: 'max_height',
    get title() {
      return i18next.t('common.maxHeight')
    },
    sortable: true,
    textAlign: 'right',
  },
  {
    accessor: 'difficulty',
    get title() {
      return i18next.t('common.difficulty')
    },
    sortable: true,
    textAlign: 'right',
    render: (s) => (typeof s.difficulty === 'number' ? s.difficulty.toFixed(2) : ''),
  },
  {
    accessor: 'is_prime',
    title: (
      <Term link={false} id="prime">
        <Trans i18nKey="common.prime" />
      </Term>
    ),
    sortable: true,
    render: (s) => <YesNo value={s.is_prime} />,
  },
  {
    accessor: 'is_excited',
    title: (
      <Term link={false} id="excited">
        <Trans i18nKey="common.excited" />
      </Term>
    ),
    sortable: true,
    render: (s) => <YesNo value={s.is_excited} />,
  },
  {
    accessor: 'is_single_orbit',
    title: (
      <Term link={false} id="monorb">
        <Trans i18nKey="generator.singleOrbit" />
      </Term>
    ),
    sortable: true,
    render: (s) => <YesNo value={s.is_single_orbit} />,
  },
  {
    accessor: 'multiplex',
    title: (
      <Term link={false} id="multiplex">
        <Trans i18nKey="common.multiplex" />
      </Term>
    ),
    sortable: true,
    textAlign: 'right',
  },
  {
    // Sorting by it puts the compatible patterns together. Hidden until
    // asked for: most patterns aren't juggled four handed.
    accessor: 'passing_interface',
    get title() {
      return i18next.t('common.passingInterface')
    },
    sortable: true,
    toggleable: true,
    defaultToggle: false,
    render: (s) =>
      s.passing_interface ? (
        <Text size="sm" ff="monospace">
          {formatPassingInterface(s.passing_interface)}
        </Text>
      ) : null,
  },
]
