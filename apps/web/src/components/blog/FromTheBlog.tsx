import { Anchor, Group, SimpleGrid, Stack, ThemeIcon, Title } from '@mantine/core'
import { Link } from 'react-router-dom'
import { BlogIcon } from '../../icons'
import { listedPosts } from '../../lib/blog'
import { blogHref } from '../../lib/routes'
import { BlogPostCard } from './BlogPostCard'
import { useTranslation } from 'react-i18next'

/** How many posts the home page shows. */
const SHOWN = 3

/**
 * The home page's latest from the blog, for everyone, signed in or not:
 * the pinned posts, then the newest, up to three, and the way to the rest.
 * Nothing while there are no posts.
 */
export function FromTheBlog() {
  const { t } = useTranslation()
  const posts = listedPosts().slice(0, SHOWN)
  if (posts.length === 0) return null
  return (
    <Stack gap="md" component="section" aria-labelledby="from-the-blog">
      <Group justify="space-between" align="center">
        <Group gap="sm" wrap="nowrap">
          <ThemeIcon size={44} radius="xl" variant="light" aria-hidden>
            <BlogIcon size={24} />
          </ThemeIcon>
          <Title order={2} size="h3" id="from-the-blog">
            {t('blog.fromTheBlog', 'From the blog')}
          </Title>
        </Group>
        <Anchor component={Link} to={blogHref()}>
          {t('blog.allPosts', 'All posts')}
        </Anchor>
      </Group>
      <SimpleGrid cols={{ base: 1, md: Math.min(posts.length, SHOWN) }} spacing="md">
        {posts.map((post) => (
          <BlogPostCard key={post.slug} post={post} />
        ))}
      </SimpleGrid>
    </Stack>
  )
}
