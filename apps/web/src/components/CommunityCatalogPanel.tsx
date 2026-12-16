import { Button, Group, Loader, Paper, SimpleGrid, Stack, Text } from '@mantine/core'
import { useDebouncedValue, useDisclosure } from '@mantine/hooks'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  addCommunityTrick,
  defaultCommunityFilters,
  trickLabel,
  trickQueries,
  type CommunityCatalogFilters,
} from '../api/tricks'
import type { Trick } from '../api/types'
import { AddIcon, DoneIcon } from '../icons'
import { invalidateTrickLibrary } from '../lib/invalidate'
import { ErrorAlert } from './ErrorAlert'
import stretched from './StretchedLink.module.css'
import { FilterDialog } from './filters/FilterDialog'
import { FilterSearch } from './filters/FilterSearch'
import { FilterRange } from './filters/FilterRange'
import { difficultyNarrows, MAX_DIFFICULTY, MIN_DIFFICULTY } from '../lib/trickFilter'
import { TrickFilterToolbar, TrickPropsFilter } from './TrickFilterBar'
import { TrickCard } from './TrickTable'
import { useTranslation } from 'react-i18next'

/** A page of shared tricks that visitors and guests can use without making copies. */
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
      errorTitle: t('shared.couldNotAddTheTrick', 'Could not add the trick'),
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
  const results = catalog.data?.tricks.filter(
    ({ trick, archived }) =>
      trick.id !== selection?.excludeId && (!selection || !archived || selection.includeArchived),
  )

  return (
    <Stack gap="sm">
      <TrickFilterToolbar
        advancedCount={Number(difficultyActive)}
        onAdvanced={open}
        onClear={() => onChange(defaultCommunityFilters)}
        canClear={Boolean(filters.q || filters.props.length || difficultyActive)}
      >
        <FilterSearch
          size="xs"
          label={t('common:search', 'Search')}
          placeholder={t('shared.nameOrSiteswap', 'Name or siteswap')}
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
        title={t('shared.advancedFilters', 'Advanced filters')}
        onReset={() => onChange({ difficulty: defaultCommunityFilters.difficulty })}
        canReset={difficultyActive}
      >
        <FilterRange
          label={t('shared.difficulty', 'Difficulty')}
          min={MIN_DIFFICULTY}
          max={MAX_DIFFICULTY}
          value={filters.difficulty}
          onChange={(difficulty) => onChange({ difficulty })}
        />
      </FilterDialog>
      {catalog.isPending && <Loader />}
      <ErrorAlert
        error={catalog.error}
        title={t('community.couldNotLoadCommunityTricks', 'Could not load community tricks')}
      />
      {results?.length === 0 && (
        <Text size="sm" c="dimmed">
          {catalog.data?.tricks.length
            ? t(
                'community.noSelectableCommunityTricksOnThisPage',
                'No selectable community tricks on this page.',
              )
            : t('community.noCommunityTricksFound', 'No community tricks found.')}
        </Text>
      )}
      {results && results.length > 0 && (
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} aria-busy={catalog.isPlaceholderData}>
          {results.map(({ trick, inLibrary, archived }) => {
            const label = archived
              ? t('shared.restoreToLibrary', 'Restore to library')
              : t('common:add', 'Add')
            const actionLabel = t(
              'community.valTrickLabelToLibrary',
              '{{val}} {{trickLabel}} to library',
              {
                val: archived ? t('shared.restore', 'Restore') : t('common:add', 'Add'),
                trickLabel: trickLabel(trick),
              },
            )
            const unavailable = selection?.unavailable?.has(trick.id)
            const selectionLabel = unavailable ? 'Already added' : 'Select'
            return (
              <Paper key={trick.id} p="sm" className={selection ? undefined : stretched.card}>
                <TrickCard
                  row={{ trick, lastPracticedAt: null }}
                  linked={!selection}
                  withoutLastPracticed
                  actions={
                    selection ? (
                      <Button
                        size="xs"
                        variant="default"
                        aria-label={`${selectionLabel} ${trickLabel(trick)}`}
                        disabled={
                          unavailable || catalog.isPlaceholderData || q !== filters.q.trim()
                        }
                        onClick={() => selection.onPick(trick)}
                      >
                        {selectionLabel}
                      </Button>
                    ) : inLibrary && !archived ? (
                      // As tall as the button it replaces, so the card keeps its size.
                      <Group gap={4} h={30} wrap="nowrap" c="dimmed" style={{ flexShrink: 0 }}>
                        <DoneIcon size={14} aria-hidden />
                        <Text size="xs">{t('community.inLibrary', 'In library')}</Text>
                      </Group>
                    ) : (
                      <Button
                        size="xs"
                        variant="default"
                        leftSection={archived ? null : <AddIcon size={14} />}
                        style={{ flexShrink: 0 }}
                        aria-label={actionLabel}
                        disabled={add.isPending || catalog.isPlaceholderData}
                        loading={add.isPending && add.variables === trick.id}
                        onClick={() => add.mutate(trick.id)}
                      >
                        {label}
                      </Button>
                    )
                  }
                />
              </Paper>
            )
          })}
        </SimpleGrid>
      )}
      {(filters.page > 1 || catalog.data?.hasMore) && (
        <Group justify="center">
          <Button
            variant="default"
            disabled={filters.page <= 1 || catalog.isPlaceholderData}
            onClick={() => onChange({ page: filters.page - 1 })}
          >
            {t('shared.previous', 'Previous')}
          </Button>
          <Button
            variant="default"
            disabled={!catalog.data?.hasMore || catalog.isPlaceholderData}
            onClick={() => onChange({ page: filters.page + 1 })}
          >
            {t('common:next', 'Next')}
          </Button>
        </Group>
      )}
    </Stack>
  )
}
