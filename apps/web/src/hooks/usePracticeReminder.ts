import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { settingsQueries } from '../api/settings'
import { statsQueries } from '../api/stats'
import { isoDate } from '../lib/dateFormat'
import { useCurrentUser } from './useCurrentUser'

const DISMISSED_KEY = 'practice-reminder-dismissed'

const readDismissed = (): string | null => {
  try {
    return localStorage.getItem(DISMISSED_KEY)
  } catch {
    return null
  }
}

/**
 * Whether today still wants practice: signed in, practice reminders on
 * in the settings, and nothing logged yet today. `known` is false until
 * that can be told (still loading, or reminders off); `streak` is the
 * current streak once read.
 */
export function usePracticeDue(): { due: boolean; known: boolean; streak: number | undefined } {
  const loggedIn = Boolean(useCurrentUser().data)
  const settingsQuery = useQuery({ ...settingsQueries.current(), enabled: loggedIn })
  const enabled = loggedIn && settingsQuery.data?.practiceReminders === true
  const todayQuery = useQuery({
    // eslint-disable-next-line react/purity -- reads the clock on purpose: the day changes while the page is open
    ...statsQueries.activity(new Date(), new Date()),
    enabled,
    // Check again now and then, so a reminder appears on a new day
    // without a reload.
    refetchInterval: 30 * 60 * 1000,
  })
  const streak = todayQuery.data?.streak
  return {
    due: enabled && streak !== undefined && !streak.practicedToday,
    known: settingsQuery.isSuccess && (!enabled || todayQuery.isSuccess),
    streak: streak?.current,
  }
}

/**
 * The practice reminder in the header's bell: a day that still wants
 * practice (`usePracticeDue`) is a reminder, dismissable for the day,
 * that goes away once something is logged. The app icon's badge says the
 * same (`useAppBadge`).
 *
 * `streak` is the current streak while the reminder shows, else null.
 */
export function usePracticeReminder(): { streak: number | null; dismiss: () => void } {
  const { due, streak } = usePracticeDue()
  // eslint-disable-next-line react/purity -- reads the clock on purpose: the day changes while the page is open
  const today = isoDate(new Date())
  const [dismissed, setDismissed] = useState(readDismissed)

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISSED_KEY, today)
    } catch {
      // Storage unavailable: dismiss for this visit only.
    }
    setDismissed(today)
  }

  return { streak: due && dismissed !== today ? (streak ?? 0) : null, dismiss }
}
