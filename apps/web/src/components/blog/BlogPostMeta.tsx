import { Anchor, Badge, Group, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import { accentColor, draftColor } from '../../colors'
import { DraftIcon, PinnedIcon, ReadingTimeIcon } from '../../icons'
import { findAuthor, formatDay, isDraft, isScheduled } from '../../lib/blog'
import type { BlogPostInfo } from '../../lib/blogPost'
import { blogAuthorHref, blogHref } from '../../lib/routes'
import { UserAvatar } from '../UserAvatar'

/**
 * What sets a post apart: pinned, and, on the dev server only, a draft
 * (private) or scheduled (published on a day to come), so a post no
 * reader can see yet never passes for one they can. Nothing for an
 * ordinary post.
 */
export function BlogPostBadges({ post }: { post: BlogPostInfo }) {
  const draft = isDraft(post)
  const scheduled = isScheduled(post)
  if (!draft && !scheduled && !post.pinned) return null
  return (
    <Group gap={6}>
      {draft ? (
        <Badge color={draftColor} variant="filled" leftSection={<DraftIcon size={12} />}>
          Draft (dev only)
        </Badge>
      ) : null}
      {scheduled ? (
        <Badge color={draftColor} variant="filled" leftSection={<DraftIcon size={12} />}>
          Scheduled for {formatDay(post.published)} (dev only)
        </Badge>
      ) : null}
      {post.pinned ? (
        <Badge color={accentColor} leftSection={<PinnedIcon size={12} />}>
          Pinned
        </Badge>
      ) : null}
    </Group>
  )
}

/**
 * Who wrote a post, linked to their page with their profile icon, when,
 * and how long it takes to read. `withUpdated` adds the day it last
 * changed, which the post's own page shows and a card leaves out.
 */
export function BlogByline({
  post,
  withUpdated = false,
}: {
  post: BlogPostInfo
  withUpdated?: boolean
}) {
  const author = findAuthor(post.author)
  const name = author?.name ?? post.author
  return (
    <Group gap="xs" wrap="wrap" align="center">
      <Group gap={6} wrap="nowrap">
        <UserAvatar username={post.author} name={name} size="sm" />
        <Anchor component={Link} to={blogAuthorHref(post.author)} size="sm" fw={500}>
          {name}
        </Anchor>
      </Group>
      <Text size="sm" c="dimmed">
        Published {formatDay(post.published)}
        {withUpdated && post.updated ? ` · Updated ${formatDay(post.updated)}` : null}
      </Text>
      <Group gap={4} wrap="nowrap">
        <ReadingTimeIcon size={14} aria-hidden />
        <Text size="sm" c="dimmed">
          {post.readingMinutes} min read
        </Text>
      </Group>
    </Group>
  )
}

/** A post's tags, each a link to the index filtered to it. */
export function BlogTags({ tags }: { tags: string[] }) {
  if (tags.length === 0) return null
  return (
    <Group gap={6}>
      {tags.map((tag) => (
        <Badge
          key={tag}
          component={Link}
          to={blogHref(tag)}
          color={accentColor}
          variant="outline"
          style={{ cursor: 'pointer' }}
        >
          {tag}
        </Badge>
      ))}
    </Group>
  )
}
