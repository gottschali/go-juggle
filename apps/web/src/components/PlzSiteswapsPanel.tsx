import { Alert, Group, SegmentedControl, Stack, Text, TextInput } from '@mantine/core'
import { SearchIcon } from '../icons'
import { useQuery } from '@tanstack/react-query'
import { lazy, useMemo, useState } from 'react'
import { filterEntries, PLZ_DEFAULT_SORT, plzQueries } from '../lib/plzData'
import { withinRadius } from '../lib/plzGeo'
import { JugglingLoaderSuspense } from './JugglingLoader'
import { PlzLocationFilter, type LocationFilterValue } from './PlzLocationFilter'
import { useSiteswapChallenge } from '../hooks/useSiteswapChallenge'
import { PLZ_CHALLENGE, plzChallengeEntry } from '../lib/plzChallenge'
import { ChallengeBar } from './SiteswapChallenge'
import { DEFAULT_PLZ_PAGE_SIZE, PlzTable, type PlzTableView, type PlzViewMode } from './PlzTable'
import { useUrlState } from '../lib/urlState'
import { dangerColor } from '../colors'
import { useTranslation, Trans } from 'react-i18next'
import { loadingText, failedText } from '../lib/translationText'

// leaflet is only needed here, keep it out of the main bundle
const PlzMap = lazy(() => import('./PlzMap'))

export default function PlzSiteswapsPanel() {
  const { t } = useTranslation()
  // Search, view, sort and page are in the address (src/lib/urlState.ts).
  const [search, setSearch] = useUrlState('search')
  const [viewMode, setViewMode] = useUrlState('plzView')
  const [sort, setSort] = useUrlState('sort', PLZ_DEFAULT_SORT[viewMode])
  const [page, setPage] = useUrlState('page')
  const [pageSize, setPageSize] = useUrlState('pageSize', DEFAULT_PLZ_PAGE_SIZE)
  const changeTableView = (change: Partial<PlzTableView>) => {
    if (change.sort) void setSort(change.sort)
    if (change.page !== undefined) void setPage(change.page)
    if (change.pageSize !== undefined) void setPageSize(change.pageSize)
  }
  const [location, setLocation] = useState<LocationFilterValue | null>(null)
  const [radiusKm, setRadiusKm] = useState(25)

  const query = useQuery(plzQueries.dataset())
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
      <Alert color={dangerColor} title={failedText('load', t('plz.dataset'))}>
        {query.error.message}
      </Alert>
    )
  }

  return (
    <Stack gap="sm">
      <ChallengeBar
        challenge={challenge}
        counting="postalCode"
        where={t('plz.inItsTown')}
        pitch={t('plz.collectThemPLZ')}
        summary={
          <>
            <Trans
              i18nKey="plz.postalCodesValid"
              count={entries.length}
              components={{ count: <Text span fw={600} /> }}
            />
            {visibleEntries.length !== entries.length ? (
              <Text span c="dimmed">
                {' '}
                {t('plz.lengthShown', { length: visibleEntries.length })}
              </Text>
            ) : null}
          </>
        }
      />

      <Group gap="sm" wrap="wrap">
        <TextInput
          placeholder={t('plz.searchPLZTown')}
          aria-label={t('common.search')}
          leftSection={<SearchIcon size={16} />}
          value={search}
          onChange={(event) => {
            void setSearch(event.currentTarget.value)
            void setPage(null)
          }}
          w={260}
        />
        <PlzLocationFilter
          value={location}
          onChange={(next) => {
            setLocation(next)
            void setPage(null)
          }}
          radiusKm={radiusKm}
          onRadiusChange={(km) => {
            setRadiusKm(km)
            void setPage(null)
          }}
        />
      </Group>

      <JugglingLoaderSuspense message={loadingText(t('plz.map'))}>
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
          onChange={(value) => {
            // The other view has columns of its own: its sort and pages start afresh.
            void setViewMode(value as PlzViewMode)
            void setSort(null)
            void setPage(null)
          }}
          data={[
            { label: t('plz.byPLZ'), value: 'plz' },
            { label: t('plz.siteswap'), value: 'siteswap' },
          ]}
        />
      </Group>

      <PlzTable
        entries={visibleEntries}
        viewMode={viewMode}
        challenge={challenge}
        view={{ sort, page, pageSize }}
        onViewChange={changeTableView}
      />
    </Stack>
  )
}
