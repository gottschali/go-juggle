import { useNavigate } from 'react-router-dom'
import {
  announcementNotice,
  blogPostNotice,
  installNotice,
  practiceReminderNotice,
  updateNotice,
  type Notice,
} from '../components/notices'
import { applyUpdate } from '../lib/appUpdate'
import { markPwaInstalled, promptPwaInstall } from '../lib/pwaInstall'
import { helpHref } from '../lib/routes'
import { useAnnouncements } from './useAnnouncements'
import { useBlogNotices } from './useBlogNotices'
import { usePracticeReminder } from './usePracticeReminder'
import { usePwaInstallOffer } from './usePwaInstallOffer'
import { useUpdateReady } from './useUpdateReady'

/**
 * Everything waiting in the header's bell, in the order it lists them: a
 * new version, today's practice reminder, the admins' announcements, then
 * the new blog posts, each newest first, and the install offer.
 */
export function useNotices(installActivity: boolean): Notice[] {
  const update = useUpdateReady()
  const reminder = usePracticeReminder()
  const { announcements, dismiss } = useAnnouncements()
  const blog = useBlogNotices()
  const install = usePwaInstallOffer(installActivity)
  const navigate = useNavigate()
  const notices: Notice[] = []
  if (update.ready) {
    notices.push(updateNotice({ onReload: () => void applyUpdate(), onDismiss: update.dismiss }))
  }
  if (reminder.streak !== null) {
    notices.push(practiceReminderNotice({ streak: reminder.streak, onDismiss: reminder.dismiss }))
  }
  for (const a of announcements) notices.push(announcementNotice(a, dismiss))
  for (const post of blog.posts) notices.push(blogPostNotice(post, blog.dismiss))
  const platform = install.option
  if (platform) {
    const onInstall = async () => {
      install.dismiss()
      if (!(await promptPwaInstall())) void navigate(helpHref('install', platform))
    }
    notices.push(
      installNotice({
        windows: platform === 'windows',
        onInstall: platform === 'ios' ? undefined : () => void onInstall(),
        onInstalled: markPwaInstalled,
        onDismiss: install.dismiss,
      }),
    )
  }
  return notices
}
