import { Loader, Paper, SimpleGrid, Stack, Text, Title } from '@mantine/core'
import { lazy, Suspense } from 'react'
import { useQuery } from '@tanstack/react-query'
import { edgeQueries } from '../../api/edge'
import { profileQueries, type Highlights } from '../../api/profile'
import { AddPastSessionButton } from '../../components/PastSessionModal'
import { ErrorAlert } from '../../components/ErrorAlert'
import { formatDuration } from '../../lib/duration'
import { sessionHref, trickHref } from '../../lib/routes'
import { EdgeImport } from './EdgeImport'
import { StatTile } from './OverviewTab'
import { ProfileBadges } from './ProfileBadges'

const PracticeMap = lazy(() => import('./PracticeMap'))
const logs = '/profile?tab=logs'
const number = (value: number) => value.toLocaleString()
type Record = Highlights['stats']['longestRun']

function recordHref(record: Record) {
  if (record?.sessionId) return sessionHref(record.sessionId)
  if (record?.trickId) return trickHref(record.trickId)
  return undefined
}

export function ProfileStats({
  stats,
  badges,
  badgeCatalog,
  own = false,
}: Highlights & { own?: boolean }) {
  return (
    <Stack gap="md">
      <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="sm">
        <StatTile
          label="Longest run"
          value={stats.longestRun ? formatDuration(stats.longestRun.value) : '–'}
          to={recordHref(stats.longestRun)}
        />
        <StatTile
          label="Longest logged period"
          value={stats.period ? number(stats.period.value) : '–'}
          to={recordHref(stats.period)}
        />
        <StatTile
          label="Most props qualified"
          value={stats.qualified ? number(stats.qualified.value) : '–'}
          to={recordHref(stats.qualified)}
        />
        <StatTile
          label="Highest throw"
          value={stats.highestThrow ? number(stats.highestThrow.value) : '–'}
          to={recordHref(stats.highestThrow)}
        />
        <StatTile label="Total catches" value={number(stats.catches)} to={own ? logs : undefined} />
        <StatTile
          label="Time juggled"
          value={formatDuration(stats.seconds)}
          to={own ? logs : undefined}
        />
        <StatTile
          label="Sessions"
          value={number(stats.sessions)}
          to={own ? '/apps/practice-log' : undefined}
        />
        <StatTile label="Days practised" value={number(stats.days)} to={own ? logs : undefined} />
      </SimpleGrid>
      {stats.props.length > 0 && (
        <Paper p="sm">
          <Title order={4}>Practice by prop</Title>
          {stats.props.map((prop) => (
            <Text key={prop.prop} size="sm" tt="capitalize">
              {prop.prop === 'unknown' ? 'Unspecified' : prop.prop}: {number(prop.attempts)}{' '}
              attempts
              {prop.qualified > 0 && prop.prop !== 'unknown' && ` · qualified ${prop.qualified}`}
            </Text>
          ))}
        </Paper>
      )}
      <ProfileBadges badges={badges} badgeCatalog={badgeCatalog} />
    </Stack>
  )
}

export function StatsTab() {
  const stats = useQuery(profileQueries.highlights())
  const points = useQuery(profileQueries.map())
  const edgePins = useQuery(edgeQueries.map())

  if (stats.isError) return <ErrorAlert error={stats.error} title="Could not load practice stats" />
  if (!stats.data) return <Loader aria-label="Loading practice stats" />
  return (
    <Stack gap="md">
      <ProfileStats {...stats.data} own />
      {points.data &&
        (points.data.length > 0 || edgePins.data?.length ? (
          <Suspense fallback={<Loader aria-label="Loading practice map" />}>
            <PracticeMap points={points.data} edgePins={edgePins.data} />
          </Suspense>
        ) : (
          <Paper p="sm">
            <Stack gap="xs" align="flex-start">
              <Title order={4}>Practice map</Title>
              <Text size="sm" c="dimmed">
                See where you&apos;ve juggled. Set a map pin from a session&apos;s menu, or add a
                past session with a pin.
              </Text>
              <AddPastSessionButton />
            </Stack>
          </Paper>
        ))}
      <EdgeImport />
      {points.isError && (
        <ErrorAlert error={points.error} title="Could not load practice locations" />
      )}
    </Stack>
  )
}
