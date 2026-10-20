import { queryOptions } from '@tanstack/react-query'
import { apiClient } from './client'
import type { Activity, StatsSummary } from './types'

/** Totals across all of the current user's practice. */
export const fetchStatsSummary = async (): Promise<StatsSummary> =>
  apiClient.get('stats/summary').json<StatsSummary>()

/** The browser's IANA time zone, which practice days are counted in. */
export const localTimeZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'

/** A local date as YYYY-MM-DD. */
export const isoDate = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Practice per local day from `from` through `to`, plus the current streak. */
export const fetchActivity = async (from: Date, to: Date): Promise<Activity> =>
  apiClient
    .get('stats/activity', {
      searchParams: { from: isoDate(from), to: isoDate(to), tz: localTimeZone() },
    })
    .json<Activity>()

const key = ['stats'] as const

export const statsQueries = {
  all: () => key,
  summary: () => queryOptions({ queryKey: [...key, 'summary'], queryFn: fetchStatsSummary }),
  /**
   * One window of the activity calendar. Both ends are in the key: keying
   * on the end alone gave two different ranges that end today one cache
   * entry, and whichever asked first won.
   */
  activity: (from: Date, to: Date) =>
    queryOptions({
      queryKey: [...key, 'activity', isoDate(from), isoDate(to)],
      queryFn: () => fetchActivity(from, to),
    }),
  /** Every activity window. */
  allActivity: () => [...key, 'activity'],
}
