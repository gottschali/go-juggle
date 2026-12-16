// The kinds of notice the header's bell (NotificationsMenu) lists: each
// builder says what one kind looks like and what can be done about it, so
// a new kind is a builder here and a line in useNotices, not a change to
// the menu.

import { Anchor, Button, Text, ThemeIcon } from '@mantine/core'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { Announcement } from '../api/announcements'
import { accentColor, announcementColor, infoColor, streakColor } from '../colors'
import { AnnouncementIcon, BlogIcon, ResetIcon, StreakIcon } from '../icons'
import type { BlogPostInfo } from '../lib/blogPost'
import { blogPostHref } from '../lib/routes'
import { timeAgo } from '../lib/relativeTime'
import { ReloadButton } from './ReloadButton'
import i18next from 'i18next'
import { Trans } from 'react-i18next'

/** One notice in the bell's list. */
export interface Notice {
  /** Stable across renders: the list's React key. */
  key: string
  icon: ReactNode
  title: string
  /** What it says; links in it close the list when followed. */
  body: ReactNode
  /** What can be done about it: buttons. */
  actions: ReactNode
}

const noticeIcon = (color: string, icon: ReactNode) => (
  <ThemeIcon variant="light" color={color} radius="xl">
    {icon}
  </ThemeIcon>
)

/** A newer version is downloaded and waiting: the one notice a signed-out visitor always can get. */
export function updateNotice({
  onReload,
  onDismiss,
}: {
  onReload: () => void
  onDismiss: () => void
}): Notice {
  return {
    key: 'update',
    icon: noticeIcon(infoColor, <ResetIcon size={16} />),
    title: i18next.t(
      'notifications.aNewVersionOfGoJuggleIsReady',
      'A new version of Go Juggle is ready',
    ),
    body: i18next.t(
      'notifications.reloadToSwitchToItAnythingUnsavedOnThis',
      'Reload to switch to it. Anything unsaved on this page would be lost.',
    ),
    actions: (
      <>
        <ReloadButton onReload={onReload} />
        <Button size="xs" variant="default" onClick={onDismiss}>
          {i18next.t('notifications.later', 'Later')}
        </Button>
      </>
    ),
  }
}

/** Reminders on and nothing logged yet today; streak is the current streak (0 for none). */
export function practiceReminderNotice({
  streak,
  onDismiss,
}: {
  streak: number
  onDismiss: () => void
}): Notice {
  return {
    key: 'reminder',
    icon: noticeIcon(streakColor, <StreakIcon size={16} weight="fill" />),
    title:
      streak > 0
        ? i18next.t(
            'notifications.keepYourStreakDayStreakGoing',
            'Keep your {{streak}}-day streak going',
            { streak },
          )
        : i18next.t('notifications.timeToPractice', 'Time to practice?'),
    body: (
      <Trans
        i18nKey="notifications.practiceReminderNotice"
        components={{
          practiceLog: (
            <Anchor component={Link} to="/apps/practice-log" size="sm">
              {' '}
            </Anchor>
          ),
        }}
      />
    ),
    actions: (
      <Button size="xs" variant="default" onClick={onDismiss}>
        {i18next.t('notifications.dismissForToday', 'Dismiss for today')}
      </Button>
    ),
  }
}

/** Where an announcement's "Read more" goes: a page of the app, or another site in a new tab. */
function readMore(link: string): ReactNode {
  if (link.startsWith('/')) {
    return (
      <Anchor component={Link} to={link} inherit>
        {i18next.t('notifications.readMore', 'Read more')}
      </Anchor>
    )
  }
  return (
    <Anchor href={link} target="_blank" rel="noopener noreferrer" inherit>
      {i18next.t('notifications.readMore', 'Read more')}
    </Anchor>
  )
}

/** News an admin announced: shown from its publish time until it expires or is dismissed. */
export function announcementNotice(
  announcement: Announcement,
  onDismiss: (id: string) => void,
): Notice {
  return {
    key: `announcement-${announcement.id}`,
    icon: noticeIcon(announcementColor, <AnnouncementIcon size={16} />),
    title: announcement.title,
    body: (
      <>
        {announcement.body ? (
          <Text size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {announcement.body}
          </Text>
        ) : null}
        <Text size="xs" c="dimmed" mt={4}>
          {timeAgo(announcement.publishAt)}
          {announcement.link ? ' · ' : null}
          {announcement.link ? readMore(announcement.link) : null}
        </Text>
      </>
    ),
    actions: (
      <Button size="xs" variant="default" onClick={() => onDismiss(announcement.id)}>
        {i18next.t('notifications.dismiss', 'Dismiss')}
      </Button>
    ),
  }
}

/**
 * A new blog post that asked to be announced (its `notify`): shown for its
 * first two weeks, until dismissed here or the post is opened: Read is a
 * plain link, as the post's page dismisses it, however the reader got there.
 */
export function blogPostNotice(post: BlogPostInfo, onDismiss: (slug: string) => void): Notice {
  return {
    key: `blog-${post.slug}`,
    icon: noticeIcon(accentColor, <BlogIcon size={16} />),
    title: post.title,
    body: post.notify,
    actions: (
      <>
        <Button size="xs" component={Link} to={blogPostHref(post.slug)}>
          {i18next.t('notifications.read', 'Read')}
        </Button>
        <Button size="xs" variant="default" onClick={() => onDismiss(post.slug)}>
          {i18next.t('notifications.dismiss', 'Dismiss')}
        </Button>
      </>
    ),
  }
}
