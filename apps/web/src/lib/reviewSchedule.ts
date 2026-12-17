import type { DueTrick, ReviewGrade, ReviewSchedule } from '../api/types'
import { achievedColor, dangerColor, partialColor, warningColor } from '../colors'
import i18next from 'i18next'

// Spaced repetition: how a schedule and its grades read as words and
// colors, kept apart from bar.ts because a review has no bar of its own.

/** A grade in one word, for the rating buttons and the history list. */
export const gradeLabels: Record<ReviewGrade, string> = {
  fail: 'Fail',
  hard: 'Hard',
  good: 'Good',
  easy: 'Easy',
}

/** A grade's color: a miss is the one worth noticing, so it takes danger. */
export const gradeColors: Record<ReviewGrade, string> = {
  fail: dangerColor,
  hard: warningColor,
  good: partialColor,
  easy: achievedColor,
}

/** Days between now and an ISO day, rounded to whole local days. */
export function daysUntil(iso: string, now = Date.now()): number {
  const day = 24 * 3600 * 1000
  const startOfDay = (ms: number) => {
    const d = new Date(ms)
    d.setHours(0, 0, 0, 0)
    return d.getTime()
  }
  return Math.round((startOfDay(new Date(iso).getTime()) - startOfDay(now)) / day)
}

/** When a trick comes back: "due today", "due in 3 days", "3 days overdue". */
export function dueLabel(iso: string, now = Date.now()): string {
  const days = daysUntil(iso, now)
  if (days === 0) return 'due today'
  if (days === 1) return 'due tomorrow'
  if (days > 1) return i18next.t('shared.dueInDays', 'due in {{days}} days', { days })
  if (days === -1) return i18next.t('shared.aDayOverdue', 'a day overdue')
  return i18next.t('shared.valDaysOverdue', '{{val}} days overdue', { val: -days })
}

/** Whether a schedule says the trick is due now. */
export const isDue = (schedule: Pick<ReviewSchedule, 'dueAt' | 'optedOut'>, now = Date.now()) =>
  !schedule.optedOut && new Date(schedule.dueAt).getTime() <= now

/** How a due trick's schedule reads in one line: "due in 3 days, every 6". */
export function scheduleSummary(
  row: Pick<DueTrick, 'dueAt' | 'intervalDays'>,
  now = Date.now(),
): string {
  const due = dueLabel(row.dueAt, now)
  return row.intervalDays
    ? i18next.t('shared.dueEveryCountDays', {
        defaultValue_one: '{{due}}, every {{count}} day',
        defaultValue_other: '{{due}}, every {{count}} days',
        count: row.intervalDays,
        due,
      })
    : due
}
