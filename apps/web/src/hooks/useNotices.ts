import {
  announcementNotice,
  blogPostNotice,
  practiceReminderNotice,
  updateNotice,
  type Notice,
} from '../components/notices'
import { applyUpdate } from '../lib/appUpdate'
import { useAnnouncements } from './useAnnouncements'
import { useBlogNotices } from './useBlogNotices'
import { usePracticeReminder } from './usePracticeReminder'
import { useUpdateReady } from './useUpdateReady'

/**
 * Everything waiting in the header's bell, in the order it lists them: a
 * new version, today's practice reminder, the admins' announcements, then
 * the new blog posts, each newest first.
 */
export function useNotices(): Notice[] {
  const update = useUpdateReady()
  const reminder = usePracticeReminder()
  const { announcements, dismiss } = useAnnouncements()
  const blog = useBlogNotices()
  const notices: Notice[] = []
  if (update.ready) {
    notices.push(updateNotice({ onReload: () => void applyUpdate(), onDismiss: update.dismiss }))
  }
  if (reminder.streak !== null) {
    notices.push(practiceReminderNotice({ streak: reminder.streak, onDismiss: reminder.dismiss }))
  }
  for (const a of announcements) notices.push(announcementNotice(a, dismiss))
  for (const post of blog.posts) notices.push(blogPostNotice(post, blog.dismiss))
  return notices
}
