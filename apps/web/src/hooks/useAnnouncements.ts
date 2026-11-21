import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { announcementQueries, dismissAnnouncement, type Announcement } from '../api/announcements'
import { useCurrentUser } from './useCurrentUser'
import { useDismissedIds } from './useDismissedIds'

const DISMISSED_KEY = 'announcements-dismissed'
/** A visitor's dismissed ids kept: announcements expire, so the oldest can go. */
const MAX_DISMISSED = 50

/**
 * The admins' announcements showing now (#225), and dismissing one. Signed
 * in, a dismissal is kept by the server, for every device; a visitor's is
 * kept in this browser.
 */
export function useAnnouncements(): {
  announcements: Announcement[]
  dismiss: (id: string) => void
} {
  const loggedIn = Boolean(useCurrentUser().data)
  const queryClient = useQueryClient()
  const query = useQuery(announcementQueries.live())
  const [dismissedHere, dismissHere] = useDismissedIds(DISMISSED_KEY, MAX_DISMISSED)
  const dismissOnServer = useMutation({
    mutationFn: dismissAnnouncement,
    meta: { errorTitle: 'Could not dismiss the announcement' },
    // A failed dismissal brings the announcement back.
    onSettled: () => queryClient.invalidateQueries({ queryKey: announcementQueries.all() }),
  })

  const dismiss = (id: string) => {
    if (loggedIn) {
      queryClient.setQueryData(announcementQueries.live().queryKey, (old) =>
        old?.filter((a) => a.id !== id),
      )
      dismissOnServer.mutate(id)
      return
    }
    dismissHere(id)
  }

  const live = query.data ?? []
  return {
    announcements: loggedIn ? live : live.filter((a) => !dismissedHere.includes(a.id)),
    dismiss,
  }
}
