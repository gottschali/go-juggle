import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { settingsQueries } from '../api/settings'
import { isoDate, statsQueries } from '../api/stats'
import { useCurrentUser } from './useCurrentUser'

const DISMISSED_KEY = 'practice-reminder-dismissed'

// The app icon badge (Badging API): only installed PWAs show it, and not
// every browser has it, so both calls are best effort.
type BadgingNavigator = Navigator & {
  setAppBadge?: (n?: number) => Promise<void>
  clearAppBadge?: () => Promise<void>
}
const badge = navigator as BadgingNavigator
const setBadge = (on: boolean) => {
  const call = on ? badge.setAppBadge?.(1) : badge.clearAppBadge?.()
  call?.catch(() => {})
}

const readDismissed = (): string | null => {
  try {
    return localStorage.getItem(DISMISSED_KEY)
  } catch {
    return null
  }
}

/**
 * The practice reminder (#104, before spaced repetition exists): with
 * reminders on in the user's settings, a day without practice yet is a
 * reminder (dismissable for the day) and a badge on the installed app's
 * icon; both go away once something is logged.
 *
 * `streak` is the current streak while the reminder shows, else null.
 */
export function usePracticeReminder(): { streak: number | null; dismiss: () => void } {
  const loggedIn = Boolean(useCurrentUser().data)
  const settingsQuery = useQuery({ ...settingsQueries.current(), enabled: loggedIn })
  const enabled = loggedIn && settingsQuery.data?.practiceReminders === true
  const today = isoDate(new Date())
  const todayQuery = useQuery({
    ...statsQueries.activity(new Date(), new Date()),
    enabled,
    // Check again now and then, so a reminder appears on a new day
    // without a reload.
    refetchInterval: 30 * 60 * 1000,
  })
  const [dismissed, setDismissed] = useState(readDismissed)
  const streak = todayQuery.data?.streak
  const due = enabled && streak !== undefined && !streak.practicedToday

  useEffect(() => {
    setBadge(due)
  }, [due])

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISSED_KEY, today)
    } catch {
      // Storage unavailable: dismiss for this visit only.
    }
    setDismissed(today)
  }

  return { streak: due && dismissed !== today ? streak.current : null, dismiss }
}
