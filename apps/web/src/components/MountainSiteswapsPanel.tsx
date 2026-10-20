import { Alert, Anchor, Button, Group, Stack, Table, Text, TextInput } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { lazy, useMemo, useState } from 'react'
import { dangerColor } from '../colors'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { SaveToListIcon, SearchIcon } from '../icons'
import { useSiteswapChallenge } from '../hooks/useSiteswapChallenge'
import {
  fetchMountainDataset,
  filterMountains,
  imageCredit,
  MOUNTAIN_CHALLENGE,
  mountainChallengeEntry,
} from '../lib/mountainData'
import { JugglingLoaderSuspense } from './JugglingLoader'
import { MountainThumbnail } from './MountainThumbnail'
import { SaveSiteswapsToListModal } from './SaveSiteswapsToListModal'
import { ChallengeBar, ChallengeStatusCell } from './SiteswapChallenge'
import { SiteswapLink } from './SiteswapLink'

// leaflet is only needed here (and on the PLZ page), keep it out of the main bundle
const MountainMap = lazy(() => import('./MountainMap'))

export function MountainSiteswapsPanel() {
  const [search, setSearch] = useState('')
  const [saving, setSaving] = useState(false)
  const loggedIn = Boolean(useCurrentUser().data)
  const query = useQuery({ queryKey: ['mountain-dataset'], queryFn: fetchMountainDataset })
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
          onChange={(event) => setSearch(event.currentTarget.value)}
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

      <Table.ScrollContainer minWidth={560}>
        <Table verticalSpacing={6} highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th />
              <Table.Th>Mountain</Table.Th>
              <Table.Th>Height (m)</Table.Th>
              <Table.Th>Normalized</Table.Th>
              <Table.Th>Balls</Table.Th>
              <Table.Th>Region</Table.Th>
              {challenge.list ? <Table.Th>Challenge</Table.Th> : null}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {visible.map((entry) => (
              <Table.Tr key={entry.name}>
                <Table.Td w={80}>
                  <MountainThumbnail entry={entry} height={40} />
                </Table.Td>
                <Table.Td>
                  {entry.article ? (
                    <Anchor
                      href={entry.article}
                      target="_blank"
                      rel="noopener noreferrer"
                      size="sm"
                    >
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
                </Table.Td>
                <Table.Td>
                  <SiteswapLink pattern={entry.height} />
                </Table.Td>
                <Table.Td>
                  <SiteswapLink pattern={entry.siteswap} />
                </Table.Td>
                <Table.Td>{entry.balls}</Table.Td>
                <Table.Td>
                  <Text size="sm">{[entry.region, entry.massif].filter(Boolean).join(', ')}</Text>
                </Table.Td>
                {challenge.list ? (
                  <Table.Td>
                    <ChallengeStatusCell entryKey={entry.height} challenge={challenge} />
                  </Table.Td>
                ) : null}
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>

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
