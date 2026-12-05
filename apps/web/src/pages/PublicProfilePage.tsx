import { Anchor, Avatar, Container, Group, Loader, Stack, Text, Title } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { HTTPError } from 'ky'
import { lazy, Suspense } from 'react'
import { Link, useParams } from 'react-router-dom'
import { trickHref } from '../lib/routes'
import { profileQueries } from '../api/profile'
import { ErrorAlert } from '../components/ErrorAlert'
import { ProfileStats } from './profile/StatsTab'

const PracticeMap = lazy(() => import('./profile/PracticeMap'))

export default function PublicProfilePage() {
  const { username = '' } = useParams()
  const profile = useQuery(profileQueries.public(username))
  const data = profile.data

  return (
    <Container size="lg">
      {profile.isError ? (
        profile.error instanceof HTTPError && profile.error.response.status === 404 ? (
          <Title order={2}>Profile unavailable</Title>
        ) : (
          <ErrorAlert error={profile.error} title="Could not load this profile" />
        )
      ) : !data ? (
        <Loader aria-label="Loading juggler profile" />
      ) : (
        <Stack gap="lg">
          <Group>
            <Avatar
              src={data.pictureUrl || undefined}
              imageProps={{ referrerPolicy: 'no-referrer' }}
            />
            <Title order={2}>{data.username}</Title>
          </Group>
          {data.bio && (
            <Text style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{data.bio}</Text>
          )}
          {data.signatureTrick && (
            <Stack gap={4}>
              <Title order={4}>Signature trick</Title>
              <Anchor component={Link} to={trickHref(data.signatureTrick.id)}>
                {data.signatureTrick.label}
              </Anchor>
            </Stack>
          )}
          {data.currentProjects && (
            <Stack gap={4}>
              <Title order={4}>Current projects</Title>
              <Text style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                {data.currentProjects}
              </Text>
            </Stack>
          )}
          {data.links.length > 0 && (
            <Group>
              {data.links.map((link) => (
                <Anchor
                  key={link}
                  href={link}
                  rel="noopener noreferrer nofollow ugc"
                  target="_blank"
                  style={{ overflowWrap: 'anywhere' }}
                >
                  {link}
                </Anchor>
              ))}
            </Group>
          )}
          <ProfileStats stats={data.stats} badges={data.badges} />
          {data.map.length > 0 && (
            <Suspense fallback={<Loader aria-label="Loading practice map" />}>
              <PracticeMap points={data.map} />
            </Suspense>
          )}
        </Stack>
      )}
    </Container>
  )
}
