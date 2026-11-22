import { Anchor, Breadcrumbs, Container, Group, Stack, Text, Title } from '@mantine/core'
import { Link, useParams } from 'react-router-dom'
import { BlogPostCard } from '../components/blog/BlogPostCard'
import { UserAvatar } from '../components/UserAvatar'
import { findAuthor, listedPosts } from '../lib/blog'
import { blogHref } from '../lib/routes'
import NotFoundPage from './NotFoundPage'

/**
 * A blog author's page: their profile icon, name and bio, then their
 * listed posts, those written with others too. Authors are files in the repository
 * (src/content/blog/authors), so this needs no account lookup and shows
 * nobody who has not written for the blog.
 */
export default function BlogAuthorPage() {
  const { username = '' } = useParams<{ username: string }>()
  const author = findAuthor(username)
  if (!author) return <NotFoundPage />
  const posts = listedPosts().filter((post) => post.authors.includes(author.username))

  return (
    <Container size="md" py="md">
      <Stack gap="md">
        <Breadcrumbs>
          <Anchor component={Link} to={blogHref()} size="sm">
            Blog
          </Anchor>
        </Breadcrumbs>
        <Group gap="md" wrap="nowrap" align="center">
          <UserAvatar username={author.username} name={author.name} size={64} />
          <Stack gap={2}>
            <Title order={1}>{author.name}</Title>
            <Text size="sm" c="dimmed">
              @{author.username}
            </Text>
          </Stack>
        </Group>
        <Text>{author.bio}</Text>
        <Title order={2} size="h3">
          Posts
        </Title>
        {posts.map((post) => (
          <BlogPostCard key={post.slug} post={post} />
        ))}
        {posts.length === 0 ? <Text c="dimmed">No posts yet.</Text> : null}
      </Stack>
    </Container>
  )
}
