import { ActionIcon, Anchor, Badge, Button, Group, Stack, Text, Tooltip } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import type { DataTableSortStatus } from 'mantine-datatable'
import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { tagQueries } from '../api/tags'
import { trickLabel, trickQueries } from '../api/tricks'
import { neutralColor } from '../colors'
import { ClearIcon, ResetIcon } from '../icons'
import type { Tag, Trick } from '../api/types'
import { practiceFilterRequest } from '../lib/practiceFilter'
import { timeAgo } from '../lib/relativeTime'
import { applyDirection, compareBy } from '../lib/tableSort'
import { tagColor } from '../lib/tagColor'
import {
  emptyTrickFilter,
  filterTricks,
  isFiltering,
  maxTrickHeight,
  type TrickFilter,
  type TrickRow,
} from '../lib/trickFilter'
import { trickHref } from '../lib/routes'
import { ErrorAlert } from './ErrorAlert'
import { PatternPreview } from './PatternPreview'
import { ResponsiveDataTable } from './ResponsiveDataTable'
import { TrickFilterBar } from './TrickFilterBar'

type SortKey = 'name' | 'siteswap' | 'props' | 'difficulty' | 'lastPracticedAt'

const sortKeys: Record<SortKey, (r: TrickRow) => string | number> = {
  name: (r) => trickLabel(r.trick).toLowerCase(),
  siteswap: (r) => r.trick.siteswap ?? '',
  props: (r) => r.trick.props ?? 0,
  difficulty: (r) => r.trick.difficulty ?? 0,
  // Never practiced sorts as the longest ago.
  lastPracticedAt: (r) => (r.lastPracticedAt ? Date.parse(r.lastPracticedAt) : 0),
}

function TagBadges({ tags }: { tags: Tag[] }) {
  return (
    <Group gap={4} wrap="wrap">
      {tags.map((tag) => (
        <Badge key={tag.id} size="sm" color={tagColor(tag)}>
          {tag.name}
        </Badge>
      ))}
    </Group>
  )
}

/** One trick as a card, for the phone layout of a table of tricks. */
export function TrickCard({
  row: { trick, lastPracticedAt },
  linked,
  tags,
  withoutLastPracticed,
}: {
  row: TrickRow
  linked: boolean
  tags?: ReactNode
  withoutLastPracticed?: boolean
}) {
  const facts = [
    trick.props != null ? `${trick.props} ${trick.props === 1 ? 'prop' : 'props'}` : null,
    trick.difficulty != null ? `difficulty ${trick.difficulty}` : null,
    withoutLastPracticed ? null : lastPracticedAt ? timeAgo(lastPracticedAt) : 'never practiced',
  ].filter(Boolean)
  return (
    <Stack gap={4}>
      <Group gap="xs" justify="space-between" wrap="nowrap">
        {linked ? (
          <Anchor component={Link} to={trickHref(trick.id)} size="sm" fw={500} truncate>
            {trickLabel(trick)}
          </Anchor>
        ) : (
          <Text size="sm" fw={500} truncate>
            {trickLabel(trick)}
          </Text>
        )}
        {trick.siteswap ? (
          <Badge variant="outline" size="sm" tt="none" style={{ flexShrink: 0 }}>
            {trick.siteswap}
          </Badge>
        ) : null}
      </Group>
      {facts.length > 0 ? (
        <Text size="xs" c="dimmed">
          {facts.join(' · ')}
        </Text>
      ) : null}
      {tags}
    </Stack>
  )
}

interface TrickTableProps {
  rows: TrickRow[]
  /** Picks a trick by clicking its row (a search dialog); without it, names link to the trick's page. */
  onPick?: (trick: Trick) => void
  /** Renders a row's tags in the table's column; plain badges by default. Cards always show plain badges. */
  renderTags?: (trick: Trick, tags: Tag[]) => ReactNode
  /** Leaves out the last-practiced column, for rows that don't know it. */
  withoutLastPracticed?: boolean
  defaultSort?: DataTableSortStatus<TrickRow>
  fetching?: boolean
  noRecordsText?: string
  /**
   * Turns on row checkboxes: the ids of the checked tricks, which may span
   * pages, and a callback for changes to them.
   */
  selection?: {
    selectedIds: string[]
    onChange: (ids: string[]) => void
    /** What to do with the selected tricks, shown above the table while any is selected. */
    actions?: ReactNode
  }
  /** Told each change of the search text, with the tricks it now matches (under all filters). */
  onSearch?: (search: string, matching: Trick[]) => void
  /** The filters the table opens with, e.g. a tag picked on a trick's page. */
  initialFilter?: Partial<TrickFilter>
  /** Offers practice-history filters for the user's own library. */
  practiceFilters?: boolean
}

const pageSizes = [10, 25, 50, 100]

/**
 * A searchable, filterable, sortable, paginated table of tricks: the trick
 * library and the trick picker's advanced search. Tags come from the
 * user's tag assignments, fetched once for the whole table.
 */
export function TrickTable({
  rows,
  onPick,
  renderTags,
  withoutLastPracticed,
  defaultSort = { columnAccessor: 'name', direction: 'asc' },
  fetching,
  noRecordsText = 'No tricks',
  selection,
  onSearch,
  initialFilter,
  practiceFilters,
}: TrickTableProps) {
  const [filter, setFilter] = useState<TrickFilter>({
    ...emptyTrickFilter,
    ...initialFilter,
    practice: practiceFilters ? (initialFilter?.practice ?? {}) : undefined,
  })
  const [sortStatus, setSortStatus] = useState<DataTableSortStatus<TrickRow>>(defaultSort)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const tagsQuery = useQuery(tagQueries.list())
  const assignmentsQuery = useQuery(tagQueries.assignments())

  const tagsById = useMemo(
    () => new Map((tagsQuery.data ?? []).map((t) => [t.id, t])),
    [tagsQuery.data],
  )
  const tagsByTrick = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const a of assignmentsQuery.data ?? [])
      map.set(a.trickId, [...(map.get(a.trickId) ?? []), a.tagId])
    return map
  }, [assignmentsQuery.data])
  const tagsOf = (trick: Trick) =>
    (tagsByTrick.get(trick.id) ?? [])
      .map((id) => tagsById.get(id))
      .filter((t): t is Tag => t !== undefined)

  const propOptions = useMemo(
    () =>
      [...new Set(rows.map((r) => r.trick.props).filter((n): n is number => n != null))].sort(
        (a, b) => a - b,
      ),
    [rows],
  )
  const practice = practiceFilterRequest(filter.practice ?? {})
  const filteringPractice = Boolean(practice.record || practice.practiced)
  const matchesQuery = useQuery({
    ...trickQueries.practiceMatches(practice),
    enabled: filteringPractice,
  })
  const practiceMatches = useMemo(
    () => (filteringPractice ? new Set(matchesQuery.data) : undefined),
    [filteringPractice, matchesQuery.data],
  )
  const maxHeight = useMemo(() => maxTrickHeight(rows), [rows])
  const filtered = useMemo(() => {
    const key = sortKeys[sortStatus.columnAccessor as SortKey] ?? sortKeys.name
    return filterTricks(rows, filter, tagsByTrick, practiceMatches).sort((a, b) =>
      applyDirection(compareBy(a, b, key), sortStatus.direction),
    )
  }, [rows, filter, tagsByTrick, practiceMatches, sortStatus])
  const lastPage = Math.max(1, Math.ceil(filtered.length / pageSize))
  const currentPage = Math.min(page, lastPage)
  const shown = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  const selectedIds = useMemo(() => new Set(selection?.selectedIds ?? []), [selection?.selectedIds])
  // The page's checkboxes see only the page; selections on other pages are kept.
  const selectionProps = selection
    ? {
        selectedRecords: shown.filter((r) => selectedIds.has(r.trick.id)),
        onSelectedRecordsChange: (pageRows: TrickRow[]) => {
          const onPage = new Set(shown.map((r) => r.trick.id))
          const elsewhere = [...selectedIds].filter((id) => !onPage.has(id))
          selection.onChange([...elsewhere, ...pageRows.map((r) => r.trick.id)])
        },
      }
    : {}
  const allMatchingSelected =
    filtered.length > 0 && filtered.every((r) => selectedIds.has(r.trick.id))

  const changeFilter = (next: TrickFilter) => {
    setFilter(next)
    setPage(1)
    if (onSearch && next.search !== filter.search)
      onSearch(
        next.search,
        filterTricks(rows, next, tagsByTrick, practiceMatches).map((r) => r.trick),
      )
  }

  return (
    <Stack gap="xs">
      <TrickFilterBar
        filter={filter}
        onChange={changeFilter}
        propOptions={propOptions}
        tags={tagsQuery.data ?? []}
        maxHeight={maxHeight}
      />
      <ErrorAlert error={matchesQuery.error} title="Could not filter tricks by practice" />
      {selection ? (
        // Always there, so selecting a trick does not push the table down.
        <Group gap="xs" wrap="nowrap" mih={32} style={{ overflowX: 'auto' }}>
          {selectedIds.size > 0 ? (
            <Group gap="xs" wrap="nowrap" data-testid="batch-actions">
              <Text size="sm" style={{ whiteSpace: 'nowrap' }}>
                {selectedIds.size} {selectedIds.size === 1 ? 'trick' : 'tricks'} selected:
              </Text>
              {selection.actions}
              <Tooltip label="Clear selection">
                <ActionIcon
                  color={neutralColor}
                  aria-label="Clear selection"
                  onClick={() => selection.onChange([])}
                >
                  <ClearIcon size={16} />
                </ActionIcon>
              </Tooltip>
              {!allMatchingSelected && filtered.length > shown.length ? (
                <Button
                  size="compact-xs"
                  variant="subtle"
                  style={{ flexShrink: 0 }}
                  onClick={() => selection.onChange(filtered.map((r) => r.trick.id))}
                >
                  {isFiltering(filter)
                    ? `Select all ${filtered.length} matching`
                    : `Select all ${filtered.length}`}
                </Button>
              ) : null}
            </Group>
          ) : null}
        </Group>
      ) : null}
      <ResponsiveDataTable<TrickRow>
        {...selectionProps}
        renderCard={(row) => (
          <TrickCard
            row={row}
            linked={!onPick}
            // A card only shows the tags; they are edited in a batch or on the trick's page.
            tags={<TagBadges tags={tagsOf(row.trick)} />}
            withoutLastPracticed={withoutLastPracticed}
          />
        )}
        renderCardAside={({ trick }) =>
          trick.siteswap ? <PatternPreview pattern={trick.siteswap} /> : null
        }
        idAccessor={(r) => r.trick.id}
        records={shown}
        fetching={fetching || (filteringPractice && matchesQuery.isPending)}
        sortStatus={sortStatus}
        onSortStatusChange={setSortStatus}
        totalRecords={filtered.length}
        recordsPerPage={pageSize}
        page={currentPage}
        onPageChange={setPage}
        recordsPerPageOptions={pageSizes}
        onRecordsPerPageChange={(size) => {
          setPageSize(size)
          setPage(1)
        }}
        withTableBorder
        highlightOnHover
        verticalSpacing="xs"
        minHeight={filtered.length === 0 ? 150 : undefined}
        noRecordsText={noRecordsText}
        emptyState={
          !matchesQuery.error && isFiltering(filter) ? (
            <Stack gap="xs" align="center" py="md">
              <Text size="sm" c="dimmed">
                No tricks match these filters
              </Text>
              <Button
                variant="light"
                leftSection={<ResetIcon size={16} />}
                onClick={() =>
                  changeFilter({ ...emptyTrickFilter, practice: practiceFilters ? {} : undefined })
                }
              >
                Clear filters
              </Button>
            </Stack>
          ) : undefined
        }
        onRowClick={onPick ? ({ record }) => onPick(record.trick) : undefined}
        rowStyle={onPick ? () => ({ cursor: 'pointer' }) : undefined}
        columns={[
          {
            accessor: 'name',
            title: 'Name',
            sortable: true,
            render: ({ trick }) =>
              onPick ? (
                <Text size="sm" fw={500}>
                  {trickLabel(trick)}
                </Text>
              ) : (
                <Anchor component={Link} to={trickHref(trick.id)} size="sm" fw={500}>
                  {trickLabel(trick)}
                </Anchor>
              ),
          },
          {
            accessor: 'siteswap',
            title: 'Siteswap',
            sortable: true,
            render: ({ trick }) =>
              trick.siteswap ? (
                <Badge variant="outline" size="sm" tt="none">
                  {trick.siteswap}
                </Badge>
              ) : null,
          },
          {
            accessor: 'props',
            title: 'Props',
            sortable: true,
            textAlign: 'right',
            render: ({ trick }) => trick.props ?? '',
          },
          {
            accessor: 'difficulty',
            title: 'Difficulty',
            sortable: true,
            textAlign: 'right',
            render: ({ trick }) => trick.difficulty ?? '',
          },
          {
            accessor: 'tags',
            title: 'Tags',
            width: 170,
            render: ({ trick }) =>
              renderTags ? renderTags(trick, tagsOf(trick)) : <TagBadges tags={tagsOf(trick)} />,
          },
          {
            accessor: 'lastPracticedAt',
            title: 'Last practiced',
            sortable: true,
            hidden: withoutLastPracticed,
            render: ({ lastPracticedAt }) => (
              <Text size="xs" c="dimmed">
                {lastPracticedAt ? timeAgo(lastPracticedAt) : 'never'}
              </Text>
            ),
          },
        ]}
      />
    </Stack>
  )
}
