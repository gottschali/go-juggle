import type { Plan, PlanEntry, TemplateEntry } from '../api/types'
import { isoDate } from '../api/stats'

/**
 * A plan is a practice session that has not started. One
 * with a day is a diary entry; the one without is the "Up next" queue, of
 * which a user has exactly one.
 */

/** What a plan is called: its day, or "Up next" for the undated queue. */
export function planTitle(plan: Pick<Plan, 'scheduledFor'>, today = new Date()): string {
  if (!plan.scheduledFor) return 'Up next'
  const day = planDay(plan.scheduledFor)
  if (isoDate(day) === isoDate(today)) return 'Today'
  const sameYear = day.getFullYear() === today.getFullYear()
  return day.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: sameYear ? undefined : 'numeric',
  })
}

/** A plan's YYYY-MM-DD day as a local Date, rather than the UTC midnight `new Date` would read it as. */
export function planDay(scheduledFor: string): Date {
  const [year, month, day] = scheduledFor.split('-').map(Number)
  return new Date(year, month - 1, day)
}

/**
 * A scheduled day that has passed unused. The plan stays as it is and is
 * still offered first: a date is never rolled forward silently.
 */
export function planIsOverdue(plan: Pick<Plan, 'scheduledFor'>, today = new Date()): boolean {
  return plan.scheduledFor != null && plan.scheduledFor < isoDate(today)
}

/**
 * Whether a YYYY-MM-DD day is one the user could have meant. A date input
 * reports every complete-looking value as it is typed, so the year 2026
 * arrives as 0002, then 0020, then 0202: a field that saves on change
 * would leave the plan scheduled two millennia ago. A year outside the
 * span the app could hold data for is a date still being typed, not a
 * choice.
 */
export function isPlausibleDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false
  const year = Number(day.slice(0, 4))
  return year >= 2000 && year <= 2999
}

/**
 * Whether an entry counts towards the session's score: ticked off by
 * hand, its target reached, or a limit that was respected. A
 * limit is never "done" (a budget is not work finished) but it does count
 * as met unless it was breached.
 */
export function entryMet(entry: Pick<PlanEntry, 'done' | 'isLimit' | 'breached'>): boolean {
  return entry.done || (entry.isLimit === true && entry.breached === false)
}

/**
 * How far an entry that is not met has got towards its bar, 0 to 1: the
 * share of a target reached so far (25 of 100 catches is a quarter). A
 * limit, and an entry with no bar, has no way of being part of the way.
 */
export function entryPartial(
  entry: Pick<PlanEntry, 'done' | 'isLimit' | 'breached' | 'bar' | 'achieved'>,
): number {
  if (entryMet(entry) || !entry.bar || entry.bar.comparator !== 'gte') return 0
  if (entry.bar.target <= 0 || !entry.achieved) return 0
  return Math.min(1, entry.achieved / entry.bar.target)
}

/**
 * How much of a plan has been achieved: the share of its entries whose
 * bar was met, and `relative`, the same counting how close the open
 * entries have got (as a list's goal completion does). Derived on every
 * read rather than stored, so correcting a log afterwards corrects the
 * score.
 */
export function planScore(
  entries: Pick<PlanEntry, 'done' | 'isLimit' | 'breached' | 'bar' | 'achieved'>[],
): {
  met: number
  total: number
  share: number
  relative: number
} {
  const total = entries.length
  const met = entries.filter(entryMet).length
  const partial = entries.reduce((sum, e) => sum + entryPartial(e), 0)
  return {
    met,
    total,
    share: total === 0 ? 0 : met / total,
    relative: total === 0 ? 0 : (met + partial) / total,
  }
}

type Entry = Pick<PlanEntry | TemplateEntry, 'kind' | 'trickId'>

/** The tricks a plan or template already names, so a picker does not offer them twice. */
export function entryTrickIds(entries: Entry[]): Set<string> {
  return new Set(entries.flatMap((e) => (e.trickId ? [e.trickId] : [])))
}

/** How many of a plan's review slots are still waiting for the scheduler to fill them. */
export function emptySlots(entries: Entry[]): number {
  return entries.filter((e) => e.kind === 'review_slot').length
}
