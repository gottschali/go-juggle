import type { Goal, Metric, MetricStats, TrickRate, PatternRecord } from '../api/types'
import { formatDuration, formatMetricValue } from './duration'
import { sideLabel } from './handSide'
import { propLabels, type PropKind } from './props'
import { estimatedCatches, estimatedSeconds } from './rate'
import i18next from 'i18next'
import { noun } from './noun'

/** How long a custom goal's text may be, as the server checks. */
export const MAX_GOAL_DESCRIPTION = 200

type GoalShape = Pick<Goal, 'stat' | 'target' | 'metric'> & {
  description?: string | null
  side?: Goal['side']
  prop?: Goal['prop']
}

/** A stat goal: one on a stat of the trick's logs, which practice can meet. */
export type StatGoal<G extends GoalShape = Goal> = G & {
  metric: Metric
  stat: NonNullable<Goal['stat']>
  target: number
}

/**
 * Whether goal is a stat goal rather than a custom one (a text only its
 * owner ticks off, e.g. "PLZ Challenge 1663: Gruyères").
 */
export const isStatGoal = <G extends GoalShape>(goal: G): goal is StatGoal<G> =>
  goal.metric != null && goal.stat != null && goal.target != null

/**
 * A goal in words, e.g. "best ≥ 100 catches", "total ≥ 1h 00m 00s" or
 * "best ≥ 20 catches, left, clubs", or a custom goal's text.
 */
export function goalSummary(goal: GoalShape): string {
  const side =
    (goal.side ? `, ${sideLabel(goal.side).toLowerCase()}` : '') +
    (goal.prop ? `, ${propLabels[goal.prop].toLowerCase()}` : '')
  if (!isStatGoal(goal)) return `${goal.description ?? ''}${side}`
  if (goal.metric === 'duration') return `${goal.stat} ≥ ${formatDuration(goal.target)}${side}`
  return `${goal.stat} ≥ ${goal.target} ${goal.metric}${side}`
}

/**
 * Where a stat goal's stat stands, e.g. "57 catches"'s "57", or null for a
 * custom goal and a stat goal without logs. A value read through the
 * catches/time conversion (a duration meeting a catches goal, say) is
 * prefixed with "~": it is an estimate at the trick's rate, not a count
 * (#203).
 */
export function goalCurrent(goal: Goal): string | null {
  if (!isStatGoal(goal) || goal.current == null) return null
  const value = formatMetricValue(goal.metric, goal.current, goal.stat === 'mean' ? 1 : 0)
  return goal.estimated ? `~${value}` : value
}

/** A goal with its trick, e.g. "753: best ≥ 100 catches". */
export function goalLabel(goal: Goal): string {
  const trick = goal.trick.name ?? goal.trick.siteswap ?? 'Trick'
  return `${trick}: ${goalSummary(goal)}`
}

/** A ready-made goal, offered with one click. All are "best ≥ target". */
export interface GoalPreset {
  id: string
  /** For a small button: catches abbreviated "c.", as on a plan's bar badges (lib/bar). */
  label: string
  metric: Metric
  stat: 'best'
  target: number
}

/**
 * The common goals for a trick taking props props: a flash (every prop
 * thrown once, so as many catches as props), a qualify (every prop thrown
 * twice), 100 catches, and a minute. The flash and qualify need the prop
 * count, so they're left out without one.
 */
export function goalPresets(props: number | null | undefined): GoalPreset[] {
  const best = { stat: 'best' } as const
  const presets: GoalPreset[] = []
  if (props && props > 0) {
    presets.push({
      id: 'flash',
      label: i18next.t('goals.flashPropsC', { props }),
      metric: 'catches',
      target: props,
      ...best,
    })
    presets.push({
      id: 'qualify',
      label: i18next.t('goals.qualifyValC', { val: 2 * props }),
      metric: 'catches',
      target: 2 * props,
      ...best,
    })
  }
  presets.push({
    id: 'catches100',
    label: i18next.t('goals.100C'),
    metric: 'catches',
    target: 100,
    ...best,
  })
  presets.push({
    id: 'minute',
    label: i18next.t('common.1Minute'),
    metric: 'duration',
    target: 60,
    ...best,
  })
  return presets
}

/**
 * The targets a record offers: what the middle juggler reached, what a
 * quarter of them reached, and the record itself. Steps that share a number
 * show once, under the higher name.
 */
export function recordPresets(
  record: Pick<PatternRecord, 'metric' | 'median' | 'p75' | 'best'>,
): GoalPreset[] {
  const metric: Metric = record.metric
  const steps = [
    { name: i18next.t('goals.typical'), target: record.median },
    { name: i18next.t('goals.strong'), target: record.p75 },
    { name: noun('record', 1, 'title'), target: record.best },
  ]
  return steps
    .filter((s, i) => steps[i + 1]?.target !== s.target)
    .map((s) => ({
      id: `${metric}-${s.name}`,
      label: `${s.name} (${metric === 'duration' ? formatDuration(s.target) : `${s.target} c.`})`,
      metric,
      stat: 'best',
      target: s.target,
    }))
}

/**
 * The one record to suggest from: the unit the trick was last practiced in,
 * or for a trick with no logs, the unit more jugglers have a result in.
 */
export function relevantRecord<R extends Pick<PatternRecord, 'metric' | 'jugglers'>>(
  records: R[],
  stats: Pick<MetricStats, 'metric' | 'lastPracticedAt'>[],
): R | undefined {
  const practiced = (r: R) => {
    const at = stats.find((s) => s.metric === r.metric)?.lastPracticedAt
    return at ? Date.parse(at) : 0
  }
  return records.toSorted((a, b) => practiced(b) - practiced(a) || b.jugglers - a.jugglers)[0]
}

/**
 * Whether goals already holds a goal equal to preset (which counts both
 * sides) on prop, null for a goal on every prop.
 */
export function hasPreset(
  goals: (Pick<Goal, 'metric' | 'stat' | 'target'> & {
    side?: Goal['side']
    prop?: Goal['prop']
  })[],
  preset: GoalPreset,
  prop: PropKind | null = null,
): boolean {
  return goals.some(
    (g) =>
      !g.side &&
      (g.prop ?? null) === prop &&
      g.metric === preset.metric &&
      g.stat === preset.stat &&
      g.target === preset.target,
  )
}

/**
 * Whether the trick's own best already meets preset, so suggesting it adds
 * only noise. A best in the other metric counts through the trick's rate, as
 * the records show it: 250 catches at 220 a minute is over a minute.
 */
export function presetReached(
  stats: Pick<MetricStats, 'metric' | 'best'>[],
  preset: GoalPreset,
  rate?: TrickRate,
): boolean {
  const best = (metric: Metric) => stats.find((s) => s.metric === metric)?.best ?? null
  const own = best(preset.metric)
  if (own != null && own >= preset.target) return true
  const other = best(preset.metric === 'catches' ? 'duration' : 'catches')
  if (other == null) return false
  const converted =
    preset.metric === 'duration' ? estimatedSeconds(other, rate) : estimatedCatches(other, rate)
  return converted != null && converted >= preset.target
}

export type GoalOrder = 'progress' | 'completion' | 'name' | 'added' | 'achieved'

export const goalOrderOptions: { value: GoalOrder; label: string }[] = [
  {
    value: 'progress',
    get label() {
      return i18next.t('goals.progressFirst')
    },
  },
  {
    value: 'completion',
    get label() {
      return i18next.t('goals.completion')
    },
  },
  {
    value: 'achieved',
    get label() {
      return i18next.t('common.achieved')
    },
  },
  {
    value: 'name',
    get label() {
      return noun('trick', 1, 'title')
    },
  },
  {
    value: 'added',
    get label() {
      return i18next.t('common.added')
    },
  },
]

/**
 * When a goal was achieved, for ordering: the day it was ticked off, or
 * for a stat goal the log from which on its logs have met it. Only
 * `GET /goals` works that out, so it is empty elsewhere.
 */
export function goalAchievedOn(goal: AchievedDates): string | null {
  return goal.achievedOn ?? goal.achievedAt ?? null
}

/** The two dates a goal may carry; both are absent on a goal rendered from less than a whole one. */
interface AchievedDates {
  achievedOn?: string | null
  achievedAt?: string | null
}

function trickName(goal: Pick<Goal, 'trick'>): string {
  return goal.trick.name ?? goal.trick.siteswap ?? ''
}

/**
 * goals in the given order. progress puts the open goals first, closest to
 * done at the top, then the achieved ones; completion is simply closest to
 * done first, achieved included; achieved puts the most recently achieved
 * first and the open ones last; added keeps the given order.
 */
export function sortGoals<G extends Pick<Goal, 'achieved' | 'progress' | 'trick'> & AchievedDates>(
  goals: G[],
  order: GoalOrder,
): G[] {
  const sorted = [...goals]
  switch (order) {
    case 'progress':
      return sorted.sort(
        (a, b) => Number(a.achieved) - Number(b.achieved) || b.progress - a.progress,
      )
    case 'completion':
      return sorted.sort((a, b) => b.progress - a.progress)
    case 'achieved':
      return sorted.sort((a, b) => {
        // Open goals, and achieved ones with no date to show, go last.
        const left = goalAchievedOn(a)
        const right = goalAchievedOn(b)
        if (left === right) return 0
        if (left == null) return 1
        if (right == null) return -1
        return right.localeCompare(left)
      })
    case 'name':
      return sorted.sort((a, b) =>
        trickName(a).localeCompare(trickName(b), undefined, { numeric: true }),
      )
    case 'added':
      return sorted
  }
}
