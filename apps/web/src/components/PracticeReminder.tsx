import { Alert, Anchor, Text } from '@mantine/core'
import { StreakIcon } from '../icons'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchSettings } from '../api/settings'
import { fetchActivity, isoDate } from '../api/stats'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { streakColor } from '../colors'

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
 * reminders on in the user's settings, a day without practice yet shows a
 * banner (dismissable for the day) and a badge on the installed app's
 * icon; both go away once something is logged.
 */
export function PracticeReminder() {
  const loggedIn = Boolean(useCurrentUser().data)
  const settingsQuery = useQuery({
    queryKey: ['settings'],
    queryFn: fetchSettings,
    enabled: loggedIn,
  })
  const enabled = loggedIn && settingsQuery.data?.practiceReminders === true
  const today = isoDate(new Date())
  const todayQuery = useQuery({
    queryKey: ['activity', 'today', today],
    queryFn: () => fetchActivity(new Date(), new Date()),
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

  if (!due || dismissed === today) return null
  return (
    <Alert
      color={streakColor}
      variant="light"
      icon={<StreakIcon size={18} weight="fill" />}
      title={
        streak.current > 0 ? `Keep your ${streak.current}-day streak going` : 'Time to practice?'
      }
      withCloseButton
      closeButtonLabel="Dismiss for today"
      onClose={() => {
        try {
          localStorage.setItem(DISMISSED_KEY, today)
        } catch {
          // Storage unavailable: dismiss for this visit only.
        }
        setDismissed(today)
      }}
      mb="md"
    >
      <Text size="sm">
        You haven&apos;t practiced yet today.{' '}
        <Anchor component={Link} to="/apps/practice-log" size="sm">
          Log a practice
        </Anchor>{' '}
        or count a run with the{' '}
        <Anchor component={Link} to="/apps/audio" size="sm">
          Audio Counter
        </Anchor>
        .
      </Text>
    </Alert>
  )
}
