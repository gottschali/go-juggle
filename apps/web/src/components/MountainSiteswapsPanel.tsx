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
import { withColon, loadingText, failedText } from '../lib/translationText'
import { noun } from '../lib/noun'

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
          {withColon(t('common.picture'))} {imageCredit(entry)}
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
      <Alert color={dangerColor} title={failedText('load', noun('mountain', 2))}>
        {query.error.message}
      </Alert>
    )
  }

  return (
    <Stack gap="sm">
      <ChallengeBar
        challenge={challenge}
        counting="mountain"
        where={t('plz.onItsSummit')}
        pitch={t('plz.climbThemMountain')}
        summary={
          <>
            <Trans
              i18nKey="plz.lengthMountainsWikipedias"
              values={{ length: entries.length }}
              components={{
                anchor: (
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
          placeholder={t('plz.searchNameHeight')}
          aria-label={t('common.search')}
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
            {t('common.saveToList')}
          </Button>
        ) : null}
      </Group>

      <JugglingLoaderSuspense message={loadingText(t('plz.map'))}>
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
                  {t('plz.mBallsNormalized', {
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
            title: noun('mountain', 1, 'title'),
            render: (entry) => <MountainName entry={entry} />,
          },
          {
            accessor: 'height',
            title: t('plz.heightM'),
            render: (entry) => <SiteswapLink pattern={entry.height} />,
          },
          {
            accessor: 'siteswap',
            title: t('common.normalized'),
            render: (entry) => <SiteswapLink pattern={entry.siteswap} />,
          },
          { accessor: 'balls', title: noun('ball', 2, 'title') },
          {
            accessor: 'region',
            title: t('plz.region'),
            render: (entry) => [entry.region, entry.massif].filter(Boolean).join(', '),
          },
          ...(challenge.list
            ? [
                {
                  accessor: 'challenge',
                  title: t('plz.challenge'),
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
          defaultName={t('plz.swissMountainSiteswaps')}
          defaultDescription={t('plz.swissMountainsWhose')}
        />
      ) : null}
    </Stack>
  )
}
