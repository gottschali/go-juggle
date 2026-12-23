const dayMonth = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' })
const dayMonthYear = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

/**
 * The format for a time axis's tick labels: a day and month, and the year
 * too when the times (in ms) fall in more than one year.
 */
export function dateTickFormat(times: number[]): Intl.DateTimeFormat {
  const years = new Set(times.map((t) => new Date(t).getFullYear()))
  return years.size > 1 ? dayMonthYear : dayMonth
}
