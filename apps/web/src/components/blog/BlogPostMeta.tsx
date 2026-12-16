import { Anchor, Avatar, Badge, Box, Group, Text, Tooltip } from '@mantine/core'
import { Fragment } from 'react'
import { Link } from 'react-router-dom'
import { accentColor, draftColor } from '../../colors'
import { DraftIcon, PinnedIcon, PrivateIcon, ReadingTimeIcon, ScheduleIcon } from '../../icons'
import { findAuthor, formatDay, isDraft, isScheduled } from '../../lib/blog'
import type { BlogPostInfo } from '../../lib/blogPost'
import { blogAuthorHref, blogHref } from '../../lib/routes'
import { UserAvatar } from '../UserAvatar'
import { StatusMark } from '../StatusMark'
import { useTranslation } from 'react-i18next'

/**
 * On the dev server only, what sets a post apart: a draft (private),
 * unlisted, or scheduled (published on a day to come), so a post no reader
 * can see yet never passes for one they can. Nothing for an ordinary post;
 * a pinned one has PinnedMark before its title.
 */
export function BlogPostStatus({ post }: { post: BlogPostInfo }) {
  const { t } = useTranslation()
  const draft = isDraft(post)
  const scheduled = isScheduled(post)
  const unlistedPreview = import.meta.env.DEV && post.visibility === 'unlisted'
  if (!draft && !scheduled && !unlistedPreview) return null
  return (
    <Group gap={6}>
      {draft ? (
        <StatusMark icon={DraftIcon} color={draftColor}>
          {t('blog.draftDevOnly', 'Draft (dev only)')}
        </StatusMark>
      ) : null}
      {unlistedPreview ? (
        <StatusMark icon={PrivateIcon} color={draftColor}>
          {t('blog.unlisted', 'Unlisted')}
        </StatusMark>
      ) : null}
      {scheduled ? (
        <StatusMark icon={ScheduleIcon} color={draftColor}>
          {t('blog.scheduledForPublishedDevOnly', 'Scheduled for {{published}} (dev only)', {
            published: formatDay(post.published),
          })}
        </StatusMark>
      ) : null}
    </Group>
  )
}

/** A pin before a pinned post's title, in the title's size. */
export function PinnedMark() {
  const { t } = useTranslation()
  return (
    <Tooltip label={t('blog.pinned', 'Pinned')}>
      <Box component="span" c={accentColor} mr={8} style={{ verticalAlign: '-0.1em' }}>
        <PinnedIcon size="0.9em" role="img" aria-label={t('blog.pinned', 'Pinned')} />
      </Box>
    </Tooltip>
  )
}

/**
 * Who wrote a post, each linked to their page, behind their profile icons,
 * when, and how long it takes to read. `withUpdated` adds the day it last
 * changed, which the post's own page shows and a card leaves out.
 */
export function BlogByline({
  post,
  withUpdated = false,
}: {
  post: BlogPostInfo
  withUpdated?: boolean
}) {
  const { t, i18n } = useTranslation()
  const authors = post.authors.map((id) => ({
    id,
    name: findAuthor(id)?.name ?? id,
  }))
  const authorParts = new Intl.ListFormat(i18n.language, {
    style: 'long',
    type: 'conjunction',
  }).formatToParts(authors.map(({ name }) => name))
  return (
    <Group gap="xs" wrap="wrap" align="center">
      <Group gap={6} wrap="nowrap">
        <Avatar.Group spacing="xs">
          {authors.map(({ id, name }) => (
            <UserAvatar key={id} username={id} name={name} size="sm" />
          ))}
        </Avatar.Group>
        <Text size="sm" fw={500}>
          {authorParts.map((part, index) => {
            if (part.type === 'literal')
              return <Fragment key={`literal-${index}`}>{part.value}</Fragment>
            const author =
              authors[authorParts.slice(0, index).filter((item) => item.type === 'element').length]
            return (
              <Anchor key={author.id} component={Link} to={blogAuthorHref(author.id)} inherit>
                {author.name}
              </Anchor>
            )
          })}
        </Text>
      </Group>
      <Text size="sm" c="dimmed">
        {t('blog.published', 'Published {{published}}', { published: formatDay(post.published) })}
        {withUpdated && post.updated
          ? t('blog.updated', '· Updated {{updated}}', { updated: formatDay(post.updated) })
          : null}
      </Text>
      <Group gap={4} wrap="nowrap">
        <ReadingTimeIcon size={14} aria-hidden />
        <Text size="sm" c="dimmed">
          {t('blog.readingMinutesMinRead', '{{readingMinutes}} min read', {
            readingMinutes: post.readingMinutes,
          })}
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
