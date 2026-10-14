import type { Plan, PlanEntry, TemplateEntry } from '../api/types'
import { isoDate } from '../api/stats'

/**
 * A plan is a practice session that has not started (docs/adr/0002). One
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

/** A plan for today, or for a day already gone: the one to offer when a session starts. */
export function planIsDue(plan: Pick<Plan, 'scheduledFor'>, today = new Date()): boolean {
  return plan.scheduledFor != null && plan.scheduledFor <= isoDate(today)
}

/**
 * Whether an entry counts towards the session's score: ticked off by
 * hand, skipped, its target reached, or a limit that was respected. A
 * limit is never "done" (a budget is not work finished) but it does count
 * as met unless it was breached.
 */
export function entryMet(entry: Pick<PlanEntry, 'done' | 'isLimit' | 'breached'>): boolean {
  return entry.done || (entry.isLimit === true && entry.breached === false)
}

/**
 * How much of a plan has been achieved: the share of its entries whose
 * bar was met. Derived on every read rather than stored, so correcting a
 * log afterwards corrects the score (docs/adr/0002).
 */
export function planScore(entries: Pick<PlanEntry, 'done' | 'isLimit' | 'breached'>[]): {
  met: number
  total: number
  share: number
} {
  const total = entries.length
  const met = entries.filter(entryMet).length
  return { met, total, share: total === 0 ? 0 : met / total }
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
