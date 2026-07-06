import { Alert, Group, SegmentedControl, Stack, TextInput } from '@mantine/core'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/icons/MagnifyingGlass'
import { useQuery } from '@tanstack/react-query'
import { lazy, useMemo, useState } from 'react'
import { createLocalStorageCompletionStore } from '../lib/completionStore'
import { computeStats, fetchPlzDataset, filterEntries } from '../lib/plzData'
import { withinRadius } from '../lib/plzGeo'
import { useCompletions } from '../hooks/useCompletions'
import { JugglingLoaderSuspense } from './JugglingLoader'
import { PlzLocationFilter, type LocationFilterValue } from './PlzLocationFilter'
import { PlzStats } from './PlzStats'
import { PlzTable, type PlzViewMode } from './PlzTable'

// leaflet is only needed here, keep it out of the main bundle
const PlzMap = lazy(() => import('./PlzMap'))

const completionStore = createLocalStorageCompletionStore()

export function PlzSiteswapsPanel() {
  const completions = useCompletions(completionStore)
  const [search, setSearch] = useState('')
  const [viewMode, setViewMode] = useState<PlzViewMode>('plz')
  const [location, setLocation] = useState<LocationFilterValue | null>(null)
  const [radiusKm, setRadiusKm] = useState(25)

  const query = useQuery({ queryKey: ['plz-dataset'], queryFn: fetchPlzDataset })
  const entries = useMemo(() => query.data?.entries ?? [], [query.data])

  const visibleEntries = useMemo(() => {
    const inRadius = location
      ? entries.filter((entry) => withinRadius(entry, location.center, radiusKm))
      : entries
    return filterEntries(inRadius, search)
  }, [entries, location, radiusKm, search])

  const stats = useMemo(
    () => computeStats(entries, completions.completed),
    [entries, completions.completed],
  )

  if (query.error instanceof Error) {
    return (
      <Alert color="red" title="Unable to load the PLZ dataset">
        {query.error.message}
      </Alert>
    )
  }

  return (
    <Stack gap="sm">
      <PlzStats stats={stats} shown={visibleEntries.length} />

      <Group gap="sm" wrap="wrap">
        <TextInput
          placeholder="Search PLZ, town, canton, siteswap"
          aria-label="Search"
          leftSection={<MagnifyingGlassIcon size={16} />}
          value={search}
          onChange={(event) => setSearch(event.currentTarget.value)}
          w={260}
        />
        <PlzLocationFilter
          value={location}
          onChange={setLocation}
          radiusKm={radiusKm}
          onRadiusChange={setRadiusKm}
        />
      </Group>

      <JugglingLoaderSuspense message="Loading map...">
        <PlzMap
          entries={visibleEntries}
          isCompleted={completions.isCompleted}
          onToggle={completions.toggle}
          filterCenter={location ? location.center : null}
          radiusKm={radiusKm}
        />
      </JugglingLoaderSuspense>

      {/* the view toggle only affects the table, so it sits right above it */}
      <Group justify="flex-end">
        <SegmentedControl
          value={viewMode}
          onChange={(value) => setViewMode(value as PlzViewMode)}
          data={[
            { label: 'By PLZ', value: 'plz' },
            { label: 'By siteswap', value: 'siteswap' },
          ]}
        />
      </Group>

      <PlzTable
        entries={visibleEntries}
        viewMode={viewMode}
        isCompleted={completions.isCompleted}
        onToggle={completions.toggle}
      />
    </Stack>
  )
}
