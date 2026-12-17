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
import { formatPassingInterface } from '../lib/passingInterface'
import { practiceFilterRequest } from '../lib/practiceFilter'
import { timeAgo } from '../lib/relativeTime'
import { applyDirection, compareBy } from '../lib/tableSort'
import { tagColor } from '../lib/tagColor'
import {
  emptyTrickFilter,
  filterTricks,
  isFiltering,
  maxTrickHeight,
  MAX_DIFFICULTY,
  type TrickFilter,
  type TrickRow,
} from '../lib/trickFilter'
import { trickHref } from '../lib/routes'
import { ErrorAlert } from './ErrorAlert'
import { PatternPreview } from './PatternPreview'
import { ResponsiveDataTable } from './ResponsiveDataTable'
import stretched from './StretchedLink.module.css'
import { TrickFilterBar } from './TrickFilterBar'
import { useTranslation } from 'react-i18next'
import { entityName } from '../lib/entityName'
import i18next from 'i18next'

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

/** One trick as a card, for the card layout of a table of tricks (the library, a list). */
export function TrickCard({
  row: { trick, lastPracticedAt },
  linked,
  listId,
  tags,
  withoutLastPracticed,
  passingInterface,
  actions,
}: {
  row: TrickRow
  linked: boolean
  listId?: string
  tags?: ReactNode
  withoutLastPracticed?: boolean
  passingInterface?: string
  /** Buttons for the trick, at the end of the line of facts. */
  actions?: ReactNode
}) {
  const { t } = useTranslation()
  const facts = [
    passingInterface
      ? t('trick.passingInterfacePassingInterface', 'Passing interface {{passingInterface}}', {
          passingInterface: formatPassingInterface(passingInterface),
        })
      : null,
    trick.props != null
      ? t('shared.countProps', {
          defaultValue_one: '{{count}} prop',
          defaultValue_other: '{{count}} props',
          count: trick.props,
        })
      : null,
    trick.difficulty != null
      ? t('shared.difficultyNOfM', 'Difficulty {{n}}/{{m}}', {
          n: trick.difficulty,
          m: MAX_DIFFICULTY,
        })
      : null,
    withoutLastPracticed ? null : lastPracticedAt ? timeAgo(lastPracticedAt) : 'never practiced',
  ].filter(Boolean)
  return (
    <Stack gap={4}>
      <Group gap="xs" justify="space-between" wrap="nowrap">
        {linked ? (
          // Inside a card with stretched.card, the whole card opens the trick.
          <Anchor
            component={Link}
            to={trickHref(trick.id, listId)}
            size="sm"
            fw={500}
            truncate
            className={stretched.link}
          >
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
      {facts.length > 0 || actions ? (
        <Group gap="xs" justify="space-between" wrap="nowrap">
          <Text size="xs" c="dimmed">
            {facts.join(' · ')}
          </Text>
          {actions}
        </Group>
      ) : null}
      {tags}
    </Stack>
  )
}

interface TrickTableProps {
  rows: TrickRow[]
  /** Picks a trick by clicking its row (a search dialog); without it, names link to the trick's page. */
  onPick?: (trick: Trick) => void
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
  /** The filters an uncontrolled table opens with. */
  initialFilter?: Partial<TrickFilter>
  /** Offers practice-history filters for the user's own library. */
  practiceFilters?: boolean
  /**
   * What the table shows (filters, sort, page), for a page that keeps it
   * elsewhere: the trick library keeps it in the URL (src/lib/urlState.ts).
   * Without it the table keeps its own, as in the search dialog.
   */
  view?: TrickTableView
  /** Told each change of the view, with only the fields that changed. */
  onViewChange?: (change: Partial<TrickTableView>) => void
}

/** What a table of tricks shows of its rows. */
export interface TrickTableView {
  filter: TrickFilter
  sort: DataTableSortStatus<TrickRow>
  /** From 1; past the last page shows the last. */
  page: number
  pageSize: number
}

const TRICK_PAGE_SIZES = [10, 25, 50, 100]
export const DEFAULT_TRICK_PAGE_SIZE = 25

/**
 * A searchable, filterable, sortable, paginated table of tricks: the trick
 * library and the trick picker's advanced search. Tags come from the
 * user's tag assignments, fetched once for the whole table.
 */
export function TrickTable({
  rows,
  onPick,
  withoutLastPracticed,
  defaultSort = { columnAccessor: 'name', direction: 'asc' },
  fetching,
  noRecordsText = i18next.t('trick.noEntities', 'No {{entity}}', {
    entity: entityName('trick', 0),
  }),
  selection,
  onSearch,
  initialFilter,
  practiceFilters,
  view: givenView,
  onViewChange,
}: TrickTableProps) {
  const { t } = useTranslation()
  const [ownView, setOwnView] = useState<TrickTableView>({
    filter: {
      ...emptyTrickFilter,
      ...initialFilter,
      practice: practiceFilters ? (initialFilter?.practice ?? {}) : undefined,
    },
    sort: defaultSort,
    page: 1,
    pageSize: DEFAULT_TRICK_PAGE_SIZE,
  })
  const { filter, sort: sortStatus, page, pageSize } = givenView ?? ownView
  const changeView = (change: Partial<TrickTableView>) => {
    if (givenView && onViewChange) onViewChange(change)
    else setOwnView((v) => ({ ...v, ...change }))
  }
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
    // A new filter starts from its first page.
    changeView({ filter: next, page: 1 })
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
      <ErrorAlert
        error={matchesQuery.error}
        title={t('trick.couldNotFilterTricksByPractice', 'Could not filter tricks by practice')}
      />
      {selection ? (
        // Always there, so selecting a trick does not push the table down.
        <Group gap="xs" wrap="nowrap" mih={32} style={{ overflowX: 'auto' }}>
          {selectedIds.size > 0 ? (
            <Group gap="xs" wrap="nowrap" data-testid="batch-actions">
              <Text size="sm" style={{ whiteSpace: 'nowrap' }}>
                {t('shared.countTricksSelected', {
                  defaultValue_one: '{{count}} trick selected:',
                  defaultValue_other: '{{count}} tricks selected:',
                  count: selectedIds.size,
                })}
              </Text>
              {selection.actions}
              <Tooltip label={t('trick.clearSelection', 'Clear selection')}>
                <ActionIcon
                  color={neutralColor}
                  aria-label={t('trick.clearSelection', 'Clear selection')}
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
                    ? t('trick.selectAllLengthMatching', 'Select all {{length}} matching', {
                        length: filtered.length,
                      })
                    : t('trick.selectAllLength', 'Select all {{length}}', {
                        length: filtered.length,
                      })}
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
        onSortStatusChange={(sort) => changeView({ sort })}
        totalRecords={filtered.length}
        recordsPerPage={pageSize}
        page={currentPage}
        onPageChange={(p) => changeView({ page: p })}
        recordsPerPageOptions={TRICK_PAGE_SIZES}
        onRecordsPerPageChange={(size) => {
          changeView({ pageSize: size, page: 1 })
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
                {t('trick.noTricksMatchTheseFilters', 'No tricks match these filters')}
              </Text>
              <Button
                variant="light"
                leftSection={<ResetIcon size={16} />}
                onClick={() =>
                  changeFilter({ ...emptyTrickFilter, practice: practiceFilters ? {} : undefined })
                }
              >
                {t('trick.clearFilters', 'Clear filters')}
              </Button>
            </Stack>
          ) : undefined
        }
        onRowClick={onPick ? ({ record }) => onPick(record.trick) : undefined}
        rowStyle={onPick ? () => ({ cursor: 'pointer' }) : undefined}
        columns={[
          {
            accessor: 'name',
            title: t('common:name', 'Name'),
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
            title: t('shared.siteswap', 'Siteswap'),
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
            title: t('shared.props', 'Props'),
            sortable: true,
            textAlign: 'right',
            render: ({ trick }) => trick.props ?? '',
          },
          {
            accessor: 'difficulty',
            title: t('shared.difficulty', 'Difficulty'),
            sortable: true,
            textAlign: 'right',
            render: ({ trick }) => trick.difficulty ?? '',
          },
          {
            accessor: 'tags',
            title: t('shared.tags', 'Tags'),
            width: 170,
            render: ({ trick }) => <TagBadges tags={tagsOf(trick)} />,
          },
          {
            accessor: 'lastPracticedAt',
            title: t('shared.lastPracticed', 'Last practiced'),
            sortable: true,
            hidden: withoutLastPracticed,
            render: ({ lastPracticedAt }) => (
              <Text size="xs" c="dimmed">
                {lastPracticedAt ? timeAgo(lastPracticedAt) : t('shared.never', 'never')}
              </Text>
            ),
          },
        ]}
      />
    </Stack>
  )
}
