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

// leaflet is only needed here (and on the PLZ page), keep it out of the main bundle
const MountainMap = lazy(() => import('./MountainMap'))

/** The mountain's name, linked to its article, and who took its picture. */
function MountainName({ entry }: { entry: MountainEntry }) {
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
          Picture: {imageCredit(entry)}
        </Text>
      ) : null}
    </div>
  )
}

export default function MountainSiteswapsPanel() {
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
      <Alert color={dangerColor} title="Unable to load the mountains">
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
        pitch="Climb them all: the Mountain Challenge tracks which heights you have juggled on the summit."
        summary={
          <>
            {entries.length} of the mountains in{' '}
            <Anchor href={query.data?.source} target="_blank" rel="noopener noreferrer">
              Wikipedia's list of Swiss mountains
            </Anchor>{' '}
            have a height in metres that is a valid siteswap.
          </>
        }
      />

      <Group gap="sm" justify="space-between">
        <TextInput
          placeholder="Search name, height, siteswap, region"
          aria-label="Search"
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
            Save to list
          </Button>
        ) : null}
      </Group>

      <JugglingLoaderSuspense message="Loading map...">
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
                  m · {entry.balls} balls · normalized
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
            title: 'Mountain',
            render: (entry) => <MountainName entry={entry} />,
          },
          {
            accessor: 'height',
            title: 'Height (m)',
            render: (entry) => <SiteswapLink pattern={entry.height} />,
          },
          {
            accessor: 'siteswap',
            title: 'Normalized',
            render: (entry) => <SiteswapLink pattern={entry.siteswap} />,
          },
          { accessor: 'balls', title: 'Balls' },
          {
            accessor: 'region',
            title: 'Region',
            render: (entry) => [entry.region, entry.massif].filter(Boolean).join(', '),
          },
          ...(challenge.list
            ? [
                {
                  accessor: 'challenge',
                  title: 'Challenge',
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
          defaultName="Swiss mountain siteswaps"
          defaultDescription="Swiss mountains whose height in metres is a valid siteswap."
        />
      ) : null}
    </Stack>
  )
}
