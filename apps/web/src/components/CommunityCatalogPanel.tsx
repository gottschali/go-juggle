import { Button, Group, Loader, Stack, Text, VisuallyHidden } from '@mantine/core'
import { useDebouncedValue, useDisclosure } from '@mantine/hooks'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import {
  addCommunityTrick,
  communityDefaultSort,
  defaultCommunityFilters,
  trickLabel,
  trickQueries,
  type CommunityCatalogFilters,
} from '../api/tricks'
import type { CommunityCatalogItem, Trick } from '../api/types'
import { AddIcon, DoneIcon } from '../icons'
import { invalidateTrickLibrary } from '../lib/invalidate'
import { ErrorAlert } from './ErrorAlert'
import { fromTrickAnimation, trickAnimatorProp } from '../lib/animatorSettings'
import { PatternPreview } from './PatternPreview'
import { ResponsiveDataTable } from './ResponsiveDataTable'
import { TablePager } from './TablePager'
import { SwipeButton, TrickSwipeView } from './TrickSwipeView'
import { FilterDialog } from './filters/FilterDialog'
import { FilterSearch } from './filters/FilterSearch'
import { FilterRange } from './filters/FilterRange'
import { difficultyNarrows, MAX_DIFFICULTY, MIN_DIFFICULTY } from '../lib/trickFilter'
import { TrickFilterToolbar, TrickPropsFilter } from './TrickFilterBar'
import { TrickCard } from './TrickTable'
import { trickColumns } from './trickColumns'
import { useTranslation } from 'react-i18next'
import { SERVER_PAGE_SIZES } from '../lib/paging'
import { failedText } from '../lib/translationText'

/**
 * A page of shared tricks that visitors and guests can use without making
 * copies, as cards or a table like the library's, sorted and paged on the
 * server.
 */
export function CommunityCatalogPanel({
  filters,
  onChange,
  selection,
  help,
}: {
  help?: React.ReactNode
  filters: CommunityCatalogFilters
  onChange: (change: Partial<CommunityCatalogFilters>) => void
  /** Selects tricks for practice or a plan when embedded in the trick picker. */
  selection?: {
    onPick: (trick: Trick) => void
    unavailable?: ReadonlySet<string>
    excludeId?: string
    includeArchived?: boolean
  }
}) {
  const { t } = useTranslation()
  const [q] = useDebouncedValue(filters.q.trim(), 250)
  const [filtering, { open, close }] = useDisclosure(false)
  const queryClient = useQueryClient()
  const options = trickQueries.community({ ...filters, q })
  const catalog = useQuery({ ...options, placeholderData: keepPreviousData })
  const add = useMutation({
    mutationFn: addCommunityTrick,
    meta: {
      errorTitle: failedText('add', t('tricks.theTrick')),
      startsGuest: true,
    },
    onSuccess: (_, id) => {
      queryClient.setQueryData(
        options.queryKey,
        (page) =>
          page && {
            ...page,
            tricks: page.tricks.map((entry) =>
              entry.trick.id === id ? { ...entry, inLibrary: true, archived: false } : entry,
            ),
          },
      )
      invalidateTrickLibrary(queryClient)
    },
  })

  const difficultyActive = difficultyNarrows(filters.difficulty)
  /** Add (or Restore) a trick to the library, or Select it in the trick picker. */
  const action = ({ trick, inLibrary, archived }: CommunityCatalogItem) => {
    const unavailable = selection?.unavailable?.has(trick.id)
    const selectionLabel = unavailable ? t('common.added') : t('common.select')
    return selection ? (
      <Button
        size="xs"
        variant="default"
        aria-label={`${selectionLabel}: ${trickLabel(trick)}`}
        disabled={unavailable || catalog.isPlaceholderData || q !== filters.q.trim()}
        onClick={() => selection.onPick(trick)}
      >
        {selectionLabel}
      </Button>
    ) : (
      <CommunityLibraryAction
        trick={trick}
        inLibrary={inLibrary}
        archived={archived}
        disabled={add.isPending || catalog.isPlaceholderData}
        loading={add.isPending && add.variables === trick.id}
        onAdd={() => add.mutate(trick.id)}
      />
    )
  }
  const sort = filters.sort ?? communityDefaultSort
  // The page's tricks being swiped through (TrickSwipeView).
  const [swiping, setSwiping] = useState<Trick[] | null>(null)
  const results = catalog.data?.tricks.filter(
    ({ trick, archived }) =>
      trick.id !== selection?.excludeId && (!selection || !archived || selection.includeArchived),
  )

  return (
    <Stack gap="sm">
      <TrickFilterToolbar
        advancedCount={Number(difficultyActive)}
        onAdvanced={open}
        onClear={() => {
          const { q, props, difficulty } = defaultCommunityFilters
          onChange({ q, props, difficulty })
        }}
        canClear={Boolean(filters.q || filters.props.length || difficultyActive)}
      >
        <FilterSearch
          size="xs"
          label={t('common.search')}
          placeholder={t('common.nameSiteswap')}
          value={filters.q}
          onChange={(q) => onChange({ q })}
          maxLength={100}
          flex="2 1 240px"
          data-autofocus
        />
        <TrickPropsFilter
          value={filters.props}
          options={catalog.data?.propCounts ?? []}
          onChange={(props) => onChange({ props })}
        />
        {help}
      </TrickFilterToolbar>
      <FilterDialog
        opened={filtering}
        onClose={close}
        title={t('common.advancedFilters')}
        onReset={() => onChange({ difficulty: defaultCommunityFilters.difficulty })}
        canReset={difficultyActive}
      >
        <FilterRange
          label={t('common.difficulty')}
          min={MIN_DIFFICULTY}
          max={MAX_DIFFICULTY}
          value={filters.difficulty}
          onChange={(difficulty) => onChange({ difficulty })}
        />
      </FilterDialog>
      {catalog.isPending && <Loader />}
      <ErrorAlert
        error={catalog.error}
        title={failedText('load', t('tricks.communityCatalog.communityTricks'))}
      />
      {results?.length === 0 && (
        <Text size="sm" c="dimmed">
          {catalog.data?.tricks.length
            ? t('tricks.communityCatalog.noSelectableCommunity')
            : t('tricks.communityCatalog.noCommunityTricks')}
        </Text>
      )}
      {swiping ? (
        <TrickSwipeView
          title={t('tricks.community')}
          entries={swiping.map((trick) => ({ trick }))}
          onClose={() => setSwiping(null)}
        />
      ) : null}
      {!selection && results && results.length > 0 ? (
        <Group gap="xs" mih={32}>
          <SwipeButton onClick={() => setSwiping(results.map((r) => r.trick))} />
        </Group>
      ) : null}
      {results && results.length > 0 && (
        <ResponsiveDataTable<CommunityCatalogItem>
          records={results}
          idAccessor={(r) => r.trick.id}
          renderCard={(item) => (
            <TrickCard
              row={{ trick: item.trick, lastPracticedAt: null }}
              linked={!selection}
              withoutLastPracticed
              actions={action(item)}
            />
          )}
          renderCardAside={({ trick }) =>
            trick.siteswap ? (
              <PatternPreview
                pattern={trick.siteswap}
                motion={fromTrickAnimation(trick.animation, trick.prop)}
                prop={trickAnimatorProp(trick.animation, trick.prop)}
              />
            ) : null
          }
          fetching={catalog.isPlaceholderData}
          sortStatus={sort}
          onSortStatusChange={(next) =>
            onChange({
              sort: { columnAccessor: String(next.columnAccessor), direction: next.direction },
            })
          }
          columns={[
            ...trickColumns<CommunityCatalogItem>(!selection),
            // Sorts the cards and the table, shown in neither: how many use a trick stays private.
            {
              accessor: 'popularity',
              title: t('tricks.communityCatalog.popularity'),
              sortable: true,
              hidden: true,
            },
            {
              accessor: 'actions',
              title: <VisuallyHidden>{t('common.actions')}</VisuallyHidden>,
              textAlign: 'right',
              render: action,
            },
          ]}
        />
      )}
      {/* Also below a page with nothing to select, to leave it. */}
      <TablePager
        total={catalog.data?.total ?? 0}
        page={filters.page}
        onPageChange={(page) => onChange({ page })}
        pageSize={filters.pageSize}
        pageSizes={SERVER_PAGE_SIZES}
        onPageSizeChange={(pageSize) => onChange({ pageSize })}
      />
    </Stack>
  )
}

/** A community trick's way into the library: Add, Restore when archived, or a mark once it is there. */
export function CommunityLibraryAction({
  trick,
  inLibrary,
  archived,
  disabled,
  loading,
  onAdd,
}: {
  trick: Trick
  inLibrary: boolean
  archived: boolean
  disabled?: boolean
  loading?: boolean
  onAdd: () => void
}) {
  const { t } = useTranslation()
  if (inLibrary && !archived) {
    return (
      // As tall as the button it replaces, so the card keeps its size.
      <Group gap={4} h={30} wrap="nowrap" c="dimmed" style={{ flexShrink: 0 }}>
        <DoneIcon size={14} aria-hidden />
        <Text size="xs">{t('tricks.communityCatalog.library')}</Text>
      </Group>
    )
  }
  return (
    <Button
      size="xs"
      variant="default"
      leftSection={archived ? null : <AddIcon size={14} />}
      style={{ flexShrink: 0 }}
      aria-label={t('tricks.communityCatalog.valTrickLabelLibrary', {
        val: archived ? t('tricks.restore') : t('common.add'),
        trickLabel: trickLabel(trick),
      })}
      disabled={disabled}
      loading={loading}
      onClick={onAdd}
    >
      {archived ? t('tricks.restoreLibrary') : t('common.add')}
    </Button>
  )
}
