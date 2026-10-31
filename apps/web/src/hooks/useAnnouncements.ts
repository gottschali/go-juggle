import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { announcementQueries, dismissAnnouncement, type Announcement } from '../api/announcements'
import { useCurrentUser } from './useCurrentUser'

const DISMISSED_KEY = 'announcements-dismissed'
/** A visitor's dismissed ids kept: announcements expire, so the oldest can go. */
const MAX_DISMISSED = 50

const readDismissed = (): string[] => {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? '[]')
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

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
  const [dismissedHere, setDismissedHere] = useState(readDismissed)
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
    const ids = [...dismissedHere.filter((d) => d !== id), id].slice(-MAX_DISMISSED)
    setDismissedHere(ids)
    try {
      localStorage.setItem(DISMISSED_KEY, JSON.stringify(ids))
    } catch {
      // Storage unavailable: dismissed for this visit only.
    }
  }

  const live = query.data ?? []
  return {
    announcements: loggedIn ? live : live.filter((a) => !dismissedHere.includes(a.id)),
    dismiss,
  }
}
