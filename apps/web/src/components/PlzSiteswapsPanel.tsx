import { Alert, Group, SegmentedControl, Stack, Text, TextInput } from '@mantine/core'
import { SearchIcon } from '../icons'
import { useQuery } from '@tanstack/react-query'
import { lazy, useMemo, useState } from 'react'
import { fetchPlzDataset, filterEntries } from '../lib/plzData'
import { withinRadius } from '../lib/plzGeo'
import { JugglingLoaderSuspense } from './JugglingLoader'
import { PlzLocationFilter, type LocationFilterValue } from './PlzLocationFilter'
import { useSiteswapChallenge } from '../hooks/useSiteswapChallenge'
import { PLZ_CHALLENGE, plzChallengeEntry } from '../lib/plzChallenge'
import { ChallengeBar } from './SiteswapChallenge'
import { PlzTable, type PlzViewMode } from './PlzTable'
import { dangerColor } from '../colors'

// leaflet is only needed here, keep it out of the main bundle
const PlzMap = lazy(() => import('./PlzMap'))

export function PlzSiteswapsPanel() {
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

  const challengeEntries = useMemo(() => entries.map(plzChallengeEntry), [entries])
  const challenge = useSiteswapChallenge(PLZ_CHALLENGE, challengeEntries)

  if (query.error instanceof Error) {
    return (
      <Alert color={dangerColor} title="Unable to load the PLZ dataset">
        {query.error.message}
      </Alert>
    )
  }

  return (
    <Stack gap="sm">
      <ChallengeBar
        challenge={challenge}
        noun="postal codes"
        where="in its town"
        pitch="Collect them all: the PLZ Challenge tracks which ones you have juggled in their town."
        summary={
          <>
            <Text span fw={600}>
              {entries.length}
            </Text>{' '}
            postal codes are valid siteswaps
            {visibleEntries.length !== entries.length ? (
              <Text span c="dimmed">
                {' '}
                ({visibleEntries.length} shown)
              </Text>
            ) : null}
          </>
        }
      />

      <Group gap="sm" wrap="wrap">
        <TextInput
          placeholder="Search PLZ, town, canton, siteswap"
          aria-label="Search"
          leftSection={<SearchIcon size={16} />}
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
          challenge={challenge}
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
        challenge={challenge}
      />
    </Stack>
  )
}
