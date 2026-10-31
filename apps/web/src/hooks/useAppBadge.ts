import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { reviewQueries } from '../api/reviews'
import { badgeCount, setBadgeCount } from '../lib/appBadge'
import { useCurrentUser } from './useCurrentUser'
import { usePracticeDue } from './usePracticeReminder'

/** How often an open app asks again, so the count follows the clock. */
const RECHECK_MS = 30 * 60 * 1000

/**
 * The installed app's icon badge (#104): how many tricks are due for
 * review; else 1 on a day that still wants practice, with practice
 * reminders on; else none, and none signed out (`badgeCount`). While the
 * app is closed the service worker sets it, on a push and on a periodic
 * sync (#226); opening the app sets it again from here.
 */
export function useAppBadge(): void {
  const meQuery = useCurrentUser()
  const loggedIn = Boolean(meQuery.data)
  const dueQuery = useQuery({
    ...reviewQueries.dueCount(),
    enabled: loggedIn,
    refetchInterval: RECHECK_MS,
  })
  const practice = usePracticeDue()

  const count = badgeCount({
    signedIn: meQuery.isPending ? null : loggedIn,
    due: dueQuery.data?.due ?? null,
    practiceDue: practice.known ? practice.due : null,
  })

  useEffect(() => {
    if (count !== null) setBadgeCount(count)
  }, [count])
}
