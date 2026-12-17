import { Group, Stack, Text } from '@mantine/core'
import type { SortStatus } from '../lib/urlState'
import {
  useDataTableColumns,
  type DataTableColumn,
  type DataTableSortStatus,
} from 'mantine-datatable'
import { useMemo } from 'react'
import type { GeneratedSiteswap } from '../api/types'
import { formatPassingInterface, looksLikePassing } from '../lib/passingInterface'
import { applyDirection, compareBy } from '../lib/tableSort'
import { pageSliceOf } from '../lib/paging'
import { SiteswapLink } from './SiteswapLink'
import { Term } from './Term'
import { PatternPreview } from './PatternPreview'
import { ResponsiveDataTable } from './ResponsiveDataTable'
import { yesColor } from '../colors'
import { StatusMark } from './StatusMark'
import { useTranslation, Trans } from 'react-i18next'
import i18next from 'i18next'
import { MAX_DIFFICULTY } from '../lib/trickFilter'

interface GeneratorResultsTableProps {
  /** The whole (filtered) result set: the table sorts it, then shows one page. */
  siteswaps: GeneratedSiteswap[]
  page: number
  /** Results per page; 0 shows them all. */
  pageSize: number
  /** The column sorted by; the page keeps it, in the URL. */
  sort: SortStatus
  /** Called when the sort changes, which also invalidates the current page. */
  onSortChange: (sort: SortStatus) => void
}

function YesNo({ value }: { value?: boolean }) {
  const { t } = useTranslation()
  return value ? (
    <StatusMark color={yesColor}>{t('generator.yes', 'Yes')}</StatusMark>
  ) : (
    <StatusMark>{t('generator.no', 'No')}</StatusMark>
  )
}

/** One generated siteswap as a card, for the phone layout of the table. */
function SiteswapCard({ s }: { s: GeneratedSiteswap }) {
  const { t } = useTranslation()
  const facts = [
    s.props != null
      ? t('shared.countProps', {
          defaultValue_one: '{{count}} prop',
          defaultValue_other: '{{count}} props',
          count: s.props,
        })
      : null,
    s.period != null ? t('generator.period3', 'period {{period}}', { period: s.period }) : null,
    s.max_height != null
      ? t('generator.maxHeightMaxHeight', 'max height {{max_height}}', { max_height: s.max_height })
      : null,
    s.multiplex && s.multiplex > 1
      ? t('generator.multiplex2', 'multiplex {{multiplex}}', { multiplex: s.multiplex })
      : null,
    looksLikePassing(s)
      ? t('generator.passingInterface2', 'passing {{passing_interface}}', {
          passing_interface: formatPassingInterface(s.passing_interface ?? ''),
        })
      : null,
  ].filter(Boolean)
  const traits = [
    s.is_prime ? 'Prime' : null,
    s.is_excited ? 'Excited' : null,
    s.is_single_orbit ? 'Single orbit' : null,
  ].filter((t): t is string => t !== null)
  return (
    <Stack gap={4}>
      <Group gap="xs" justify="space-between" wrap="nowrap">
        <SiteswapLink pattern={s.notation} />
        {typeof s.difficulty === 'number' ? (
          <Text size="xs" c="dimmed">
            {t('shared.difficultyNOfM', 'Difficulty {{n}}/{{m}}', {
              n: s.difficulty.toFixed(2),
              m: MAX_DIFFICULTY,
            })}
          </Text>
        ) : null}
      </Group>
      {s.entry || s.exit ? (
        <Text size="xs" c="dimmed">
          {[s.entry, s.exit].filter(Boolean).join(' … ')}
        </Text>
      ) : null}
      <Text size="xs" c="dimmed">
        {facts.join(' · ')}
      </Text>
      {traits.length > 0 ? (
        <Text size="xs" fw={500} c={yesColor}>
          {traits.join(' · ')}
        </Text>
      ) : null}
    </Stack>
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
  sort: sortStatus,
  onSortChange,
}: GeneratorResultsTableProps) {
  const { t } = useTranslation()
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
      passing_interface: (s) => s.passing_interface ?? '',
    }
    const key = keys[sortStatus.columnAccessor] ?? keys.notation
    return [...siteswaps].sort((a, b) => applyDirection(compareBy(a, b, key), sortStatus.direction))
  }, [siteswaps, sortStatus])

  const records = useMemo(() => pageSliceOf(sorted, page, pageSize), [sorted, page, pageSize])
  // Hidden columns, shown from the header's context menu, are remembered.
  const { effectiveColumns } = useDataTableColumns<GeneratedSiteswap>({
    key: COLUMNS_KEY,
    columns: COLUMNS,
  })

  return (
    <ResponsiveDataTable<GeneratedSiteswap>
      renderCard={(s) => <SiteswapCard s={s} />}
      renderCardAside={(s) => <PatternPreview pattern={s.notation} />}
      idAccessor="notation"
      records={records}
      sortStatus={sortStatus}
      onSortStatusChange={(status: DataTableSortStatus<GeneratedSiteswap>) =>
        onSortChange({ columnAccessor: String(status.columnAccessor), direction: status.direction })
      }
      withTableBorder
      highlightOnHover
      minHeight={records.length === 0 ? 150 : undefined}
      noRecordsText={t('shared.noMatchingSiteswaps', 'No matching siteswaps')}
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
      return i18next.t('shared.notation', 'Notation')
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
      return i18next.t('shared.props', 'Props')
    },
    sortable: true,
    textAlign: 'right',
  },
  {
    accessor: 'period',
    title: (
      <Term link={false} id="period">
        <Trans i18nKey="shared.period">Period</Trans>
      </Term>
    ),
    sortable: true,
    textAlign: 'right',
  },
  {
    accessor: 'max_height',
    get title() {
      return i18next.t('shared.maxHeight', 'Max height')
    },
    sortable: true,
    textAlign: 'right',
  },
  {
    accessor: 'difficulty',
    get title() {
      return i18next.t('shared.difficulty', 'Difficulty')
    },
    sortable: true,
    textAlign: 'right',
    render: (s) => (typeof s.difficulty === 'number' ? s.difficulty.toFixed(2) : ''),
  },
  {
    accessor: 'is_prime',
    title: (
      <Term link={false} id="prime">
        <Trans i18nKey="shared.prime">Prime</Trans>
      </Term>
    ),
    sortable: true,
    render: (s) => <YesNo value={s.is_prime} />,
  },
  {
    accessor: 'is_excited',
    title: (
      <Term link={false} id="excited">
        <Trans i18nKey="shared.excited">Excited</Trans>
      </Term>
    ),
    sortable: true,
    render: (s) => <YesNo value={s.is_excited} />,
  },
  {
    accessor: 'is_single_orbit',
    title: (
      <Term link={false} id="monorb">
        <Trans i18nKey="generator.singleOrbit">Single orbit</Trans>
      </Term>
    ),
    sortable: true,
    render: (s) => <YesNo value={s.is_single_orbit} />,
  },
  {
    accessor: 'multiplex',
    title: (
      <Term link={false} id="multiplex">
        <Trans i18nKey="shared.multiplex">Multiplex</Trans>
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
      return i18next.t('shared.passingInterface', 'Passing Interface')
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
