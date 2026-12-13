import { Button, Group, Loader, NumberInput, Paper, SimpleGrid, Stack, Text } from '@mantine/core'
import { useDebouncedValue, useDisclosure } from '@mantine/hooks'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  addCommunityTrick,
  trickLabel,
  trickQueries,
  type CommunityCatalogFilters,
} from '../api/tricks'
import type { Trick } from '../api/types'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { invalidateTrickLibrary } from '../lib/invalidate'
import { ErrorAlert } from './ErrorAlert'
import { FilterDialog } from './filters/FilterDialog'
import { FilterSearch } from './filters/FilterSearch'
import { StartGuestButton } from './StartGuestButton'
import { TrickFilterToolbar } from './TrickFilterBar'
import { TrickCard } from './TrickTable'

/** A page of shared tricks that visitors and guests can use without making copies. */
export function CommunityCatalogPanel({
  filters,
  onChange,
  selection,
}: {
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
  const [q] = useDebouncedValue(filters.q.trim(), 250)
  const [filtering, { open, close }] = useDisclosure(false)
  const queryClient = useQueryClient()
  const user = useCurrentUser().data
  const options = trickQueries.community({ ...filters, q })
  const catalog = useQuery({ ...options, placeholderData: keepPreviousData })
  const add = useMutation({
    mutationFn: addCommunityTrick,
    meta: { errorTitle: 'Could not add trick' },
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

  const results = catalog.data?.tricks.filter(
    ({ trick, archived }) =>
      trick.id !== selection?.excludeId && (!selection || !archived || selection.includeArchived),
  )

  return (
    <Stack gap="sm">
      <TrickFilterToolbar
        advancedCount={Number(filters.difficulty > 0)}
        onAdvanced={open}
        onClear={() => onChange({ q: '', props: 0, difficulty: 0 })}
        canClear={Boolean(filters.q || filters.props || filters.difficulty)}
      >
        <FilterSearch
          size="xs"
          label="Search"
          placeholder="Name or siteswap"
          value={filters.q}
          onChange={(q) => onChange({ q })}
          maxLength={100}
          flex="2 1 240px"
          data-autofocus
        />
        <NumberInput
          size="xs"
          label="Props"
          placeholder="Any"
          min={1}
          max={32_767}
          value={filters.props || ''}
          onChange={(value) => onChange({ props: typeof value === 'number' ? value : 0 })}
          allowDecimal={false}
          clampBehavior="strict"
          hideControls
          flex="1 1 140px"
        />
      </TrickFilterToolbar>
      <FilterDialog
        opened={filtering}
        onClose={close}
        title="Advanced filters"
        onReset={() => onChange({ difficulty: 0 })}
        canReset={filters.difficulty > 0}
      >
        <NumberInput
          label="Difficulty"
          placeholder="Any"
          min={1}
          max={10}
          value={filters.difficulty || ''}
          onChange={(value) => onChange({ difficulty: typeof value === 'number' ? value : 0 })}
          allowDecimal={false}
          clampBehavior="strict"
        />
      </FilterDialog>
      {catalog.isPending && <Loader />}
      <ErrorAlert error={catalog.error} title="Could not load community tricks" />
      {results?.length === 0 && (
        <Text size="sm" c="dimmed">
          {catalog.data?.tricks.length
            ? 'No selectable community tricks on this page.'
            : 'No community tricks found.'}
        </Text>
      )}
      {results && results.length > 0 && (
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} aria-busy={catalog.isPlaceholderData}>
          {results.map(({ trick, inLibrary, archived }) => {
            const label = archived ? 'Restore' : 'Add'
            const actionLabel = `${label} ${trickLabel(trick)} to library`
            const unavailable = selection?.unavailable?.has(trick.id)
            const selectionLabel = unavailable ? 'Already added' : 'Select'
            return (
              <Paper key={trick.id} p="sm">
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
                      <Text size="xs" c="dimmed">
                        In library
                      </Text>
                    ) : user === null ? (
                      <StartGuestButton
                        label={label}
                        aria-label={actionLabel}
                        variant="default"
                        onStarted={() => add.mutate(trick.id)}
                        disabled={add.isPending || catalog.isPlaceholderData}
                      />
                    ) : (
                      <Button
                        size="xs"
                        variant="default"
                        aria-label={actionLabel}
                        disabled={!user || add.isPending || catalog.isPlaceholderData}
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
            Previous
          </Button>
          <Button
            variant="default"
            disabled={!catalog.data?.hasMore || catalog.isPlaceholderData}
            onClick={() => onChange({ page: filters.page + 1 })}
          >
            Next
          </Button>
        </Group>
      )}
    </Stack>
  )
}
