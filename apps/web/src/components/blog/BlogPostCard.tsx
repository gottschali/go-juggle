import { Anchor, Card, Stack, Text, Title } from '@mantine/core'
import { Link } from 'react-router-dom'
import type { BlogPostInfo } from '../../lib/blogPost'
import { blogPostHref } from '../../lib/routes'
import { BlogByline, BlogPostBadges, BlogTags } from './BlogPostMeta'

/**
 * A post's preview, as the blog's index, an author's page and the home
 * page list it: its title (the link to it), summary, byline and tags.
 */
export function BlogPostCard({ post }: { post: BlogPostInfo }) {
  return (
    <Card padding="lg" radius="md" component="article">
      <Stack gap="xs">
        <BlogPostBadges post={post} />
        <Title order={3}>
          <Anchor component={Link} to={blogPostHref(post.slug)} inherit c="inherit">
            {post.title}
          </Anchor>
        </Title>
        <Text>{post.summary}</Text>
        <BlogByline post={post} />
        <BlogTags tags={post.tags} />
      </Stack>
    </Card>
  )
}
