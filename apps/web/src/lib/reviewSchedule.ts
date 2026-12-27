import type { DueTrick, ReviewSchedule } from '../api/types'
import i18next from 'i18next'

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
  if (days > 1) return i18next.t('plans.reviewSchedule.dueDays', { days })
  if (days === -1) return i18next.t('plans.reviewSchedule.dayOverdue')
  return i18next.t('plans.reviewSchedule.valDaysOverdue', { val: -days })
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
    ? i18next.t('plans.reviewSchedule.dueCountDays', { count: row.intervalDays, due })
    : due
}
