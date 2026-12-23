import { Anchor, Breadcrumbs, Container, Group, Loader, Stack, Text, Title } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { Link, Navigate, useParams } from 'react-router-dom'
import { profileQueries } from '../api/profile'
import { BlogPostCard } from '../components/blog/BlogPostCard'
import { BlogAuthorBio } from '../components/blog/BlogAuthorBio'
import { UserAvatar } from '../components/UserAvatar'
import { findAuthor, listedPosts } from '../lib/blog'
import { blogHref, publicProfileHref } from '../lib/routes'
import NotFoundPage from './NotFoundPage'
import { useTranslation } from 'react-i18next'
import { noun } from '../lib/noun'
import { loadingText } from '../lib/translationText'

/** Resolves a blog credit to a public profile or renders the author’s posts. */
export default function BlogAuthorPage() {
  const { t } = useTranslation()
  const { authorId = '' } = useParams()
  const author = findAuthor(authorId)
  const profileUsername = author?.profileUsername
  const profile = useQuery({
    ...profileQueries.public(profileUsername ?? ''),
    enabled: Boolean(profileUsername),
  })
  if (!author) return <NotFoundPage />
  if (profileUsername && profile.isPending && profile.fetchStatus !== 'paused')
    return <Loader aria-label={loadingText(t('blog.authorProfile'))} />
  if (profileUsername && profile.data && !profile.isError)
    return <Navigate to={publicProfileHref(profile.data.username)} replace />

  const posts = listedPosts().filter((post) => post.authors.includes(author.id))

  return (
    <Container size="md" py="md">
      <Stack gap="md">
        <Breadcrumbs>
          <Anchor component={Link} to={blogHref()} size="sm">
            {t('common.blog')}
          </Anchor>
        </Breadcrumbs>
        <Group gap="md" wrap="nowrap" align="center">
          <UserAvatar username={author.id} name={author.name} src={author.avatar} size={64} />
          <Stack gap={4}>
            <Title order={1}>{author.name}</Title>
            {author.bio ? <BlogAuthorBio bio={author.bio} /> : null}
          </Stack>
        </Group>
        <Title order={2} size="h3">
          {noun('post', 2, 'title')}
        </Title>
        {posts.map((post) => (
          <BlogPostCard key={post.slug} post={post} />
        ))}
        {posts.length === 0 ? (
          <Text c="dimmed">{t('common.noEntityYet', { entity: noun('post', 0) })}</Text>
        ) : null}
      </Stack>
    </Container>
  )
}
