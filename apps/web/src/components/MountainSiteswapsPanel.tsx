import { Alert, Anchor, Button, Group, Stack, Text, TextInput } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { lazy, useMemo, useState } from 'react'
import { dangerColor } from '../colors'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { SaveToListIcon, SearchIcon } from '../icons'
import { useSiteswapChallenge } from '../hooks/useSiteswapChallenge'
import {
  MOUNTAIN_CHALLENGE,
  filterMountains,
  imageCredit,
  mountainChallengeEntry,
  mountainQueries,
  type MountainEntry,
} from '../lib/mountainData'
import { JugglingLoaderSuspense } from './JugglingLoader'
import { MountainThumbnail } from './MountainThumbnail'
import { SaveSiteswapsToListModal } from './SaveSiteswapsToListModal'
import { ChallengeBar, ChallengeStatusCell } from './SiteswapChallenge'
import { SiteswapLink } from './SiteswapLink'
import { ResponsiveDataTable } from './ResponsiveDataTable'
import { PatternPreview } from './PatternPreview'
import { useUrlState } from '../lib/urlState'
import { Trans, useTranslation } from 'react-i18next'

// leaflet is only needed here (and on the PLZ page), keep it out of the main bundle
const MountainMap = lazy(() => import('./MountainMap'))

/** The mountain's name, linked to its article, and who took its picture. */
function MountainName({ entry }: { entry: MountainEntry }) {
  const { t } = useTranslation()
  return (
    <div>
      {entry.article ? (
        <Anchor href={entry.article} target="_blank" rel="noopener noreferrer" size="sm">
          {entry.name}
        </Anchor>
      ) : (
        <Text size="sm">{entry.name}</Text>
      )}
      {imageCredit(entry) ? (
        <Text size="xs" c="dimmed">
          {t('plz.picture2', 'Picture:')} {imageCredit(entry)}
        </Text>
      ) : null}
    </div>
  )
}

export default function MountainSiteswapsPanel() {
  const { t } = useTranslation()
  const [search, setSearch] = useUrlState('search')
  const [saving, setSaving] = useState(false)
  const loggedIn = Boolean(useCurrentUser().data)
  const query = useQuery(mountainQueries.dataset())
  const entries = useMemo(() => query.data?.entries ?? [], [query.data])
  const visible = useMemo(() => filterMountains(entries, search), [entries, search])
  const challengeEntries = useMemo(() => entries.map(mountainChallengeEntry), [entries])
  const challenge = useSiteswapChallenge(MOUNTAIN_CHALLENGE, challengeEntries)

  if (query.error instanceof Error) {
    return (
      <Alert
        color={dangerColor}
        title={t('shared.unableToLoadNoun', 'Unable to load {{noun}}', {
          noun: t('plz.mountains', 'mountains'),
        })}
      >
        {query.error.message}
      </Alert>
    )
  }

  return (
    <Stack gap="sm">
      <ChallengeBar
        challenge={challenge}
        noun="mountains"
        where="on its summit"
        pitch={t(
          'plz.climbThemAllTheMountainChallengeTracks',
          'Climb them all: the Mountain Challenge tracks which heights you have juggled on the summit.',
        )}
        summary={
          <>
            <Trans
              i18nKey="plz.mountainsValidSiteswapsSummary"
              values={{ length: entries.length }}
              components={{
                link: (
                  <Anchor href={query.data?.source} target="_blank" rel="noopener noreferrer">
                    {' '}
                  </Anchor>
                ),
              }}
            />
          </>
        }
      />

      <Group gap="sm" justify="space-between">
        <TextInput
          placeholder={t(
            'plz.searchNameHeightSiteswapRegion',
            'Search name, height, siteswap, region',
          )}
          aria-label={t('common:search', 'Search')}
          leftSection={<SearchIcon size={16} />}
          value={search}
          onChange={(event) => void setSearch(event.currentTarget.value)}
          w={280}
        />
        {loggedIn ? (
          <Button
            variant="light"
            leftSection={<SaveToListIcon size={16} />}
            disabled={visible.length === 0}
            onClick={() => setSaving(true)}
          >
            {t('plz.saveToList', 'Save to list')}
          </Button>
        ) : null}
      </Group>

      <JugglingLoaderSuspense message={t('plz.loadingMap', 'Loading map...')}>
        <MountainMap entries={visible} />
      </JugglingLoaderSuspense>

      <ResponsiveDataTable<MountainEntry>
        records={visible}
        idAccessor="name"
        verticalSpacing={6}
        highlightOnHover
        renderCardAside={(entry) => <PatternPreview pattern={entry.siteswap} />}
        renderCard={(entry) => (
          <Group gap="sm" wrap="nowrap" align="flex-start">
            <MountainThumbnail entry={entry} height={48} />
            <Stack gap={2} miw={0} flex={1}>
              <Group gap="xs" justify="space-between" wrap="nowrap">
                <MountainName entry={entry} />
                {challenge.list ? (
                  <ChallengeStatusCell entryKey={entry.height} challenge={challenge} />
                ) : null}
              </Group>
              <Group gap={6}>
                <SiteswapLink pattern={entry.height} />
                <Text size="xs" c="dimmed">
                  {t('plz.mBallsNormalized', 'm · {{balls}} balls · normalized', {
                    balls: entry.balls,
                  })}
                </Text>
                <SiteswapLink pattern={entry.siteswap} />
              </Group>
              <Text size="xs" c="dimmed">
                {[entry.region, entry.massif].filter(Boolean).join(', ')}
              </Text>
            </Stack>
          </Group>
        )}
        columns={[
          {
            accessor: 'thumbnail',
            title: '',
            width: 80,
            render: (entry) => <MountainThumbnail entry={entry} height={40} />,
          },
          {
            accessor: 'name',
            title: t('plz.mountain', 'Mountain'),
            render: (entry) => <MountainName entry={entry} />,
          },
          {
            accessor: 'height',
            title: t('plz.heightM', 'Height (m)'),
            render: (entry) => <SiteswapLink pattern={entry.height} />,
          },
          {
            accessor: 'siteswap',
            title: t('shared.normalized', 'Normalized'),
            render: (entry) => <SiteswapLink pattern={entry.siteswap} />,
          },
          { accessor: 'balls', title: t('shared.balls', 'Balls') },
          {
            accessor: 'region',
            title: t('plz.region', 'Region'),
            render: (entry) => [entry.region, entry.massif].filter(Boolean).join(', '),
          },
          ...(challenge.list
            ? [
                {
                  accessor: 'challenge',
                  title: t('plz.challenge', 'Challenge'),
                  render: (entry: MountainEntry) => (
                    <ChallengeStatusCell entryKey={entry.height} challenge={challenge} />
                  ),
                },
              ]
            : []),
        ]}
      />

      {saving ? (
        <SaveSiteswapsToListModal
          opened
          onClose={() => setSaving(false)}
          notations={visible.map((e) => e.height)}
          defaultName={t('plz.swissMountainSiteswaps', 'Swiss mountain siteswaps')}
          defaultDescription={t(
            'plz.swissMountainsWhoseHeightInMetresIsA',
            'Swiss mountains whose height in metres is a valid siteswap.',
          )}
        />
      ) : null}
    </Stack>
  )
}
