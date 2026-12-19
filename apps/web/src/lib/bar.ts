import type { Bar, CriterionStat, PlanEntry } from '../api/types'
import { formatDuration, formatMetricValue } from './duration'
import { propLabels } from './props'
import { sideLabel } from './handSide'
import i18next from 'i18next'
import { listParts } from './translationText'

/**
 * A bar is what counts as having practiced a trick: a metric, a statistic
 * over one session's logs, a comparator, and a target. It
 * appears as a trick's baseline criterion and as a plan entry's override,
 * and the comparator makes it one of two different things:
 *
 * - `gte` is a target. The entry is open until the session reaches it and
 *   ticks itself off when it does.
 * - `lte` is a limit: a budget, satisfied for as long as it is respected
 *   and breached, not failed, once it is crossed. It never ticks itself
 *   off, since a limit is met at zero.
 */

/** Whether the bar is a budget to stay under rather than a target to reach. */
export const isLimit = (bar: Pick<Bar, 'comparator'>) => bar.comparator === 'lte'

/**
 * Whether a bar can ring: only a total-duration one, the single bar whose
 * crossing can be predicted from the clock rather than from the next log.
 * The server rejects the alarm flag on any other.
 */
export const canRing = (bar: Pick<Bar, 'metric' | 'stat' | 'side'>) =>
  bar.metric === 'duration' && bar.stat === 'total' && bar.side !== 'both'

/** What each statistic reads over a session, for a picker's labels. */
export const statOptions: { value: CriterionStat; label: string; description: string }[] = [
  {
    value: 'best',
    get label() {
      return i18next.t('common.best')
    },
    get description() {
      return i18next.t('practice.bar.bestSingleAttempt')
    },
  },
  {
    value: 'mean',
    get label() {
      return i18next.t('practice.bar.average')
    },
    get description() {
      return i18next.t('practice.bar.meanSession')
    },
  },
  {
    value: 'total',
    get label() {
      return i18next.t('common.total')
    },
    get description() {
      return i18next.t('practice.bar.everythingSessionAdded')
    },
  },
  {
    value: 'count',
    get label() {
      return i18next.t('practice.attempts')
    },
    get description() {
      return i18next.t('practice.bar.howManyAttempts')
    },
  },
]

/**
 * Catches abbreviated for a badge or a table cell, spelled out in prose.
 * A phone's plan row has no width to spare for "catches" twice over.
 */
const catchesUnit = (compact: boolean) => (compact ? 'c.' : 'catches')

/** How much a bar asks for, without saying whether it is a target or a limit. */
function quantity(bar: Bar, compact: boolean): string {
  if (bar.stat === 'count') {
    const kind = bar.metric === 'duration' ? 'timed attempt' : 'attempt'
    return compact ? `${bar.target}x` : `${bar.target} ${kind}${bar.target === 1 ? '' : 's'}`
  }
  const value = formatMetricValue(bar.metric, bar.target, bar.stat === 'mean' ? 1 : 0)
  const amount = bar.metric === 'catches' ? `${value} ${catchesUnit(compact)}` : value
  if (bar.stat === 'mean') return `${amount} ${compact ? 'avg' : 'on average'}`
  if (bar.stat === 'total') return `${amount} ${compact ? 'total' : 'in total'}`
  return amount
}

/**
 * A bar in words, as the plan reads it: "50 catches", "10m 00s in total",
 * "10 attempts", "at most 15m 00s in total", each with ", left" or
 * ", right" when it counts one hand only. `compact` is the same bar for a
 * badge, where every character costs width: "50 c.", "10x", "<= 15m 00s
 * total".
 */
export function barSummary(bar: Bar, { compact = false }: { compact?: boolean } = {}): string {
  const amount = quantity(bar, compact)
  const text = !isLimit(bar)
    ? amount
    : compact
      ? `\u2264${amount}`
      : i18next.t('practice.bar.atMost', { amount })
  return listParts([
    text,
    bar.side && sideLabel(bar.side).toLowerCase(),
    bar.prop && propLabels[bar.prop].toLowerCase(),
  ])
}

/**
 * The same bar in the stored terms, for a tooltip: "best >= 50 catches",
 * the way a goal is written.
 */
export function barExact(bar: Bar): string {
  const op = isLimit(bar) ? '≤' : '≥'
  const value =
    bar.metric === 'duration' ? formatDuration(bar.target) : `${bar.target} ${bar.metric}`
  const side =
    (bar.side ? `, ${sideLabel(bar.side).toLowerCase()}` : '') +
    (bar.prop ? `, ${propLabels[bar.prop].toLowerCase()}` : '')
  return `${bar.stat} ${op} ${value}${side}`
}

/**
 * Where the session stands against an entry's bar: "32 of 50 catches",
 * "7m 30s of 10m 00s", or null for an entry with no bar or no progress
 * read yet. `compact` abbreviates catches, for a plan row on a phone.
 */
export function entryProgress(
  entry: { bar: PlanEntry['bar']; achieved?: number | null },
  { compact = false }: { compact?: boolean } = {},
): string | null {
  const { bar, achieved } = entry
  if (!bar || achieved == null) return null
  if (bar.stat === 'count')
    return i18next.t('practice.bar.achievedTarget', {
      achieved: Math.round(achieved),
      target: bar.target,
    })
  const unit = bar.metric === 'catches' ? ` ${catchesUnit(compact)}` : ''
  const decimals = bar.stat === 'mean' ? 1 : 0
  return i18next.t('practice.bar.metricMetric2Unit', {
    metric: formatMetricValue(bar.metric, achieved, decimals),
    metric2: formatMetricValue(bar.metric, bar.target, decimals),
    unit,
  })
}

/** How far an entry is along its bar, 0 to 1; null without a bar. A limit fills up as its budget is used. */
export function entryShare(entry: Pick<PlanEntry, 'bar' | 'achieved'>): number | null {
  const { bar, achieved } = entry
  if (!bar || achieved == null || bar.target <= 0) return null
  return Math.min(1, Math.max(0, achieved / bar.target))
}

/** A ready-made bar, offered with one tap when a trick has none. */
export interface BarPreset {
  id: string
  label: string
  bar: Bar
}

/**
 * The bars a trick taking `props` props is usually held to: a flash
 * (every prop thrown once), a qualify (twice), 100 catches, and a minute,
 * mirroring the goal presets so the same trick reads the same way in both
 * places. The flash and qualify need the prop count and are left out
 * without one.
 */
export function barPresets(props: number | null | undefined): BarPreset[] {
  const hundredCatches = 100
  const base = { stat: 'best', comparator: 'gte' } as const
  const presets: BarPreset[] = []
  if (props && props > 0) {
    presets.push({
      id: 'flash',
      label: i18next.t('practice.bar.flashProps', { props }),
      bar: { metric: 'catches', target: props, ...base },
    })
    presets.push({
      id: 'qualify',
      label: i18next.t('practice.bar.qualifyVal', { val: 2 * props }),
      bar: { metric: 'catches', target: 2 * props, ...base },
    })
  }
  presets.push({
    id: 'catches100',
    label: i18next.t('practice.countCatches', { count: hundredCatches }),
    bar: { metric: 'catches', target: hundredCatches, ...base },
  })
  presets.push({
    id: 'minute',
    label: i18next.t('common.1Minute'),
    bar: { metric: 'duration', target: 60, ...base },
  })
  return presets
}

/** The two building blocks a plan entry's override adds to a trick: so many attempts, or so long. */
export const volumePresets: BarPreset[] = [
  {
    id: 'reps10',
    get label() {
      return i18next.t('practice.bar.10Attempts')
    },
    bar: { metric: 'catches', stat: 'count', comparator: 'gte', target: 10 },
  },
  {
    id: 'minutes10',
    get label() {
      return i18next.t('practice.bar.10Minutes')
    },
    bar: { metric: 'duration', stat: 'total', comparator: 'gte', target: 600 },
  },
  {
    id: 'cap15',
    get label() {
      return i18next.t('practice.bar.15Minutes')
    },
    bar: { metric: 'duration', stat: 'total', comparator: 'lte', target: 900 },
  },
]
