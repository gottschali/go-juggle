import { Anchor, Box, Card, Group, Image, Stack, Text, Title } from '@mantine/core'
import { Link } from 'react-router-dom'
import type { BlogPostInfo } from '../../lib/blogPost'
import { blogPostHref } from '../../lib/routes'
import { BlogByline, BlogPostStatus, BlogTags, PinnedMark } from './BlogPostMeta'

/** The cover, small and decorative: the title beside it says what the post is. */
function Thumbnail({ src, size }: { src: string; size: number }) {
  return (
    <Image src={src} alt="" loading="lazy" radius="sm" fit="cover" w={size} h={size} flex="none" />
  )
}

/**
 * A post's preview, as the blog's index, an author's page and the home
 * page list it: its title (the link to it), summary, byline and tags, and
 * its cover beside them, small, if it has one. The cover is decorative
 * here (the title says what the post is), so the post's page describes it.
 */
export function BlogPostCard({ post }: { post: BlogPostInfo }) {
  return (
    <Card padding="lg" radius="md" component="article">
      <Group gap="md" align="flex-start" wrap="nowrap">
        <Stack gap="xs" flex={1} miw={0}>
          <BlogPostStatus post={post} />
          {/* On a phone the cover sits beside the title only, so the
              byline below keeps the card's width. */}
          <Group gap="sm" align="flex-start" wrap="nowrap">
            <Title order={3} flex={1} miw={0}>
              {post.pinned ? <PinnedMark /> : null}
              <Anchor component={Link} to={blogPostHref(post.slug)} inherit c="inherit">
                {post.title}
              </Anchor>
            </Title>
            {post.image ? (
              <Box hiddenFrom="sm">
                <Thumbnail src={post.image} size={56} />
              </Box>
            ) : null}
          </Group>
          <Text>{post.summary}</Text>
          <BlogByline post={post} />
          <BlogTags tags={post.tags} />
        </Stack>
        {post.image ? (
          <Box visibleFrom="sm">
            <Thumbnail src={post.image} size={112} />
          </Box>
        ) : null}
      </Group>
    </Card>
  )
}
