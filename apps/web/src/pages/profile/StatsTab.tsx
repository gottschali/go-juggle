import { Loader, Paper, SimpleGrid, Stack, Text, Title } from '@mantine/core'
import { propLabels, type PropKind } from '../../lib/props'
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
import { useTranslation } from 'react-i18next'
import { noun } from '../../lib/noun'
import { loadingText, capitalizeFirst, failedText } from '../../lib/translationText'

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
  const { t } = useTranslation()
  return (
    <Stack gap="md">
      <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="sm">
        <StatTile
          label={t('common.longestRun')}
          value={stats.longestRun ? formatDuration(stats.longestRun.value) : '–'}
          to={recordHref(stats.longestRun)}
        />
        <StatTile
          label={t('profile.stats.longestLoggedPeriod')}
          value={stats.period ? number(stats.period.value) : '–'}
          to={recordHref(stats.period)}
        />
        <StatTile
          label={t('profile.stats.propsQualified')}
          value={stats.qualified ? number(stats.qualified.value) : '–'}
          to={recordHref(stats.qualified)}
        />
        <StatTile
          label={t('profile.stats.highestThrow')}
          value={stats.highestThrow ? number(stats.highestThrow.value) : '–'}
          to={recordHref(stats.highestThrow)}
        />
        <StatTile
          label={t('profile.stats.totalCatches')}
          value={number(stats.catches)}
          to={own ? logs : undefined}
        />
        <StatTile
          label={t('profile.stats.timeJuggled')}
          value={formatDuration(stats.seconds)}
          to={own ? logs : undefined}
        />
        <StatTile
          label={noun('session', 2, 'title')}
          value={number(stats.sessions)}
          to={own ? '/apps/practice-log' : undefined}
        />
        <StatTile
          label={t('profile.stats.daysPractised')}
          value={number(stats.days)}
          to={own ? logs : undefined}
        />
      </SimpleGrid>
      {stats.props.length > 0 && (
        <Paper p="sm">
          <Title order={4}>{t('profile.stats.practiceProp')}</Title>
          {stats.props.map((prop) => (
            <Text key={prop.prop} size="sm">
              {t('common.labelled', {
                label:
                  prop.prop in propLabels
                    ? propLabels[prop.prop as PropKind]
                    : t('profile.stats.unspecified'),
                value: [
                  t('profile.stats.countAttempts', {
                    count: prop.attempts,
                    attempts: number(prop.attempts),
                  }),
                  prop.qualified > 0 &&
                    prop.prop !== 'unknown' &&
                    t('profile.stats.qualified', { qualified: prop.qualified }),
                ]
                  .filter(Boolean)
                  .join(' · '),
              })}
            </Text>
          ))}
        </Paper>
      )}
      <ProfileBadges badges={badges} badgeCatalog={badgeCatalog} />
    </Stack>
  )
}

export function StatsTab() {
  const { t } = useTranslation()
  const stats = useQuery(profileQueries.highlights())
  const points = useQuery(profileQueries.map())
  const edgePins = useQuery(edgeQueries.map())

  if (stats.isError)
    return (
      <ErrorAlert
        error={stats.error}
        title={failedText('load', t('profile.stats.practiceStats'))}
      />
    )
  if (!stats.data) return <Loader aria-label={loadingText(t('profile.stats.practiceStats'))} />
  return (
    <Stack gap="md">
      <ProfileStats {...stats.data} own />
      {points.data &&
        (points.data.length > 0 || edgePins.data?.length ? (
          <Suspense fallback={<Loader aria-label={loadingText(t('profile.practiceMap'))} />}>
            <PracticeMap points={points.data} edgePins={edgePins.data} />
          </Suspense>
        ) : (
          <Paper p="sm">
            <Stack gap="xs" align="flex-start">
              <Title order={4}>{capitalizeFirst(t('profile.practiceMap'))}</Title>
              <Text size="sm" c="dimmed">
                {t('profile.stats.seeWhereYouve')}
              </Text>
              <AddPastSessionButton />
            </Stack>
          </Paper>
        ))}
      <EdgeImport />
      {points.isError && (
        <ErrorAlert
          error={points.error}
          title={failedText('load', t('profile.stats.practiceLocations'))}
        />
      )}
    </Stack>
  )
}
