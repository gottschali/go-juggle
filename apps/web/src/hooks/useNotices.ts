import {
  announcementNotice,
  practiceReminderNotice,
  updateNotice,
  type Notice,
} from '../components/notices'
import { applyUpdate } from '../lib/appUpdate'
import { useAnnouncements } from './useAnnouncements'
import { usePracticeReminder } from './usePracticeReminder'
import { useUpdateReady } from './useUpdateReady'

/**
 * Everything waiting in the header's bell, in the order it lists them: a
 * new version, today's practice reminder, then the admins' announcements,
 * newest first.
 */
export function useNotices(): Notice[] {
  const update = useUpdateReady()
  const reminder = usePracticeReminder()
  const { announcements, dismiss } = useAnnouncements()
  const notices: Notice[] = []
  if (update.ready) {
    notices.push(updateNotice({ onReload: () => void applyUpdate(), onDismiss: update.dismiss }))
  }
  if (reminder.streak !== null) {
    notices.push(practiceReminderNotice({ streak: reminder.streak, onDismiss: reminder.dismiss }))
  }
  for (const a of announcements) notices.push(announcementNotice(a, dismiss))
  return notices
}
