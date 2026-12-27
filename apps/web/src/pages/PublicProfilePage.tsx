import { Anchor, Container, Group, Loader, Paper, Stack, Text, Title } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { HTTPError } from 'ky'
import { lazy, Suspense } from 'react'
import { Link, useParams } from 'react-router-dom'
import { publishedPostsByProfile } from '../lib/blog'
import { blogPostHref, trickHref } from '../lib/routes'
import { listQueries } from '../api/lists'
import { profileQueries } from '../api/profile'
import { ErrorAlert } from '../components/ErrorAlert'
import { ListGroup } from '../components/TrickListsPanel'
import { AccountAvatar } from '../components/UserAvatar'
import { accountName } from '../lib/accounts'
import { propIcons } from '../iconSets'
import { propLabels } from '../lib/props'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { ProfileStats } from './profile/StatsTab'
import { useTranslation, Trans } from 'react-i18next'
import { noun } from '../lib/noun'
import { loadingText, capitalizeFirst, failedText } from '../lib/translationText'

const PracticeMap = lazy(() => import('./profile/PracticeMap'))

export default function PublicProfilePage() {
  const { t } = useTranslation()
  const { username = '' } = useParams()
  const profile = useQuery(profileQueries.public(username))
  const data = profile.data
  const me = useCurrentUser().data
  const settings = useQuery({
    ...profileQueries.settings(),
    enabled: Boolean(me && me.username === data?.username),
  })
  const showMapSharingNote =
    me && me.username === data?.username && settings.data?.shareMap === false
  const posts = data ? publishedPostsByProfile(data.username) : []
  // The profile's public lists, its most popular first.
  const lists = useQuery({
    ...listQueries.discover({ owner: username, sort: 'popular', limit: 24, offset: 0 }),
    enabled: Boolean(data),
  })

  return (
    <Container size="lg">
      {profile.isError ? (
        profile.error instanceof HTTPError && profile.error.response.status === 404 ? (
          <Title order={2}>{t('profile.publicProfile.unavailable')}</Title>
        ) : (
          <ErrorAlert
            error={profile.error}
            title={failedText('load', t('profile.publicProfile.profile'))}
          />
        )
      ) : !data ? (
        <Loader aria-label={loadingText(t('profile.publicProfile.profile'))} />
      ) : (
        <Stack gap="lg">
          <Group wrap="nowrap">
            <AccountAvatar
              username={data.username}
              builtIn={data.builtIn}
              src={data.pictureUrl}
              size={48}
            />
            <Title order={2}>{accountName(data.username, data.builtIn)}</Title>
          </Group>
          {data.bio && (
            <Text style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{data.bio}</Text>
          )}
          {data.props?.length ? (
            <Group gap="md" aria-label={noun('prop', 2, 'title')}>
              {data.props.map((kind) => {
                const Icon = propIcons[kind]
                return (
                  <Group key={kind} gap={4} wrap="nowrap">
                    <Icon size={16} aria-hidden />
                    <Text size="sm">{propLabels[kind]}</Text>
                  </Group>
                )
              })}
            </Group>
          ) : null}
          {data.signatureTrick && (
            <Stack gap={4}>
              <Title order={4}>{t('profile.signatureTrick')}</Title>
              <Anchor component={Link} to={trickHref(data.signatureTrick.id)}>
                {data.signatureTrick.label}
              </Anchor>
            </Stack>
          )}
          {data.currentProjects && (
            <Stack gap={4}>
              <Title order={4}>{t('profile.currentProjects')}</Title>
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
          {posts.length > 0 && (
            <Stack component="section" aria-labelledby="profile-blog-posts" gap={4}>
              <Title id="profile-blog-posts" order={3}>
                {t('profile.publicProfile.blogPosts')}
              </Title>
              {posts.map((post) => (
                <Anchor key={post.slug} component={Link} to={blogPostHref(post.slug)}>
                  {post.title}
                </Anchor>
              ))}
            </Stack>
          )}
          {lists.data && lists.data.lists.length > 0 ? (
            <ListGroup title={noun('list', 2, 'title')} lists={lists.data.lists} />
          ) : null}
          {/* The app's own accounts practise nothing: no stats or map. */}
          {data.builtIn ? null : <ProfileStats stats={data.stats} badges={data.badges} />}
          {data.builtIn ? null : data.map.length > 0 ? (
            <Suspense fallback={<Loader aria-label={loadingText(t('profile.practiceMap'))} />}>
              <PracticeMap points={data.map} />
            </Suspense>
          ) : showMapSharingNote ? (
            <Paper p="sm">
              <Stack gap="xs" align="flex-start">
                <Title order={4}>{capitalizeFirst(t('profile.practiceMap'))}</Title>
                <Text size="sm" c="dimmed">
                  <Trans i18nKey="profile.publicProfile.seeNoteTurn">
                    Only you can see this note. Turn on{' '}
                    <strong>Share practice map on public profile</strong> in settings to show
                    approximate locations to visitors.
                  </Trans>
                </Text>
                <Anchor component={Link} to="/profile?tab=juggler" size="sm">
                  {t('profile.publicProfile.openProfileSettings')}
                </Anchor>
              </Stack>
            </Paper>
          ) : null}
        </Stack>
      )}
    </Container>
  )
}
