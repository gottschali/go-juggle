import type { Goal, Metric, PracticeLog, TrickRate } from '../api/types'
import { estimatedCatches, estimatedSeconds } from './rate'

/**
 * A trick's progression over time: the best run of each day it was
 * practised, the record those days add up to, a trend through the recent
 * days and, when the trend says something, where it is heading. Plateau
 * detection reads the same series. All of it is computed from the logs
 * the client already has.
 */

const DAY = 86_400_000

const median = (xs: number[]) => {
  const s = xs.toSorted((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** One practised day: its best run and the record standing at the end of it. */
export interface DayBest {
  /** Local midnight of the day. */
  t: Date
  best: number
  /** The running best up to and including this day. */
  record: number
}

/**
 * A log's best run read in `metric`: as logged, or converted through the
 * trick's rate. A catches log timed as well reads its own time.
 * Null when the log cannot be read that way (no rate, or a run too short
 * to convert), and for a watch's new best that nobody has confirmed.
 */
export function logValue(
  log: Pick<PracticeLog, 'metric' | 'maxValue' | 'durationSeconds' | 'bestUnconfirmed'>,
  metric: Metric,
  rate: TrickRate | undefined,
): number | null {
  if (log.maxValue == null || log.bestUnconfirmed) return null
  if (log.metric === metric) return log.maxValue
  if (metric === 'duration') return log.durationSeconds ?? estimatedSeconds(log.maxValue, rate)
  return estimatedCatches(log.maxValue, rate)
}

const localDay = (iso: string) => {
  const d = new Date(iso)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

/** One run on the chart, standing in its day's column. */
export interface DayRun {
  /** Local midnight of the day. */
  t: number
  value: number
}

/** Every log's best run read in `metric`, on its day, without those that cannot be read that way. */
export function dayRuns(
  logs: PracticeLog[],
  metric: Metric,
  rate: TrickRate | undefined,
): DayRun[] {
  return logs.flatMap((log) => {
    const value = logValue(log, metric, rate)
    return value == null ? [] : [{ t: localDay(log.performedAt).getTime(), value }]
  })
}

/**
 * The best run of each practised day, oldest first, with the running
 * record beside it. One point a day keeps the trend from drowning in the
 * noise of single attempts.
 */
export function dailyBests(
  logs: PracticeLog[],
  metric: Metric,
  rate: TrickRate | undefined,
): DayBest[] {
  const byDay = new Map<number, number>()
  for (const { t, value } of dayRuns(logs, metric, rate)) {
    byDay.set(t, Math.max(byDay.get(t) ?? -Infinity, value))
  }
  let record = -Infinity
  return [...byDay.entries()]
    .sort(([a], [b]) => a - b)
    .map(([t, best]) => {
      record = Math.max(record, best)
      return { t: new Date(t), best, record }
    })
}

/** The metric a trick's chart starts in: the one most of its logs are in. */
export function primaryMetric(logs: PracticeLog[]): Metric {
  const timed = logs.filter((l) => l.metric === 'duration').length
  return timed > logs.length - timed ? 'duration' : 'catches'
}

/** A least-squares line through the recent day bests. */
export interface Trend {
  /** Value at time t (ms): intercept + slope * t. */
  at: (t: number) => number
  /** Change per day. */
  perDay: number
  /** How much of the spread the line explains, 0 to 1. */
  r2: number
  /**
   * Whether the line ends where the last few days are. A straight line
   * through a long history that bent (slow for a year, quick lately) can
   * fit well overall and still end far below today's runs; it predicts
   * nothing then.
   */
  fitsRecent: boolean
  /** The days the line was fitted to. */
  from: Date
  to: Date
}

/**
 * How far back the chart and its trend look. Progress is rarely linear
 * over months, so the default fits the recent part; a longer window shows
 * the whole history and a trend through all of it.
 */
export const progressionWindows = [
  { value: '90', label: '3 months', days: 90 },
  { value: '365', label: '1 year', days: 365 },
  { value: 'all', label: 'All', days: Infinity },
] as const
export type ProgressionWindow = (typeof progressionWindows)[number]['value']
export const TREND_WINDOW_DAYS = 90
/** The trend needs this many practised days in the window ... */
export const TREND_MIN_DAYS = 5
/** ... spread over at least this long. */
export const TREND_MIN_SPAN_DAYS = 14

/** The days within `windowDays` of the last one. */
export function lastDays(days: DayBest[], windowDays: number): DayBest[] {
  const last = days.at(-1)
  if (!last) return []
  return days.filter((d) => last.t.getTime() - d.t.getTime() <= windowDays * DAY)
}

/** The last this many days are what the trend's end is checked against ... */
export const RECENT_DAYS = 5
/** ... and it may be this far off them, as a share. */
export const RECENT_TOLERANCE = 0.25

/** The trend through the last `windowDays` days of practice, or null with too little data. */
export function trend(days: DayBest[], windowDays: number = TREND_WINDOW_DAYS): Trend | null {
  const last = days.at(-1)
  if (!last) return null
  const recent = lastDays(days, windowDays)
  if (recent.length < TREND_MIN_DAYS) return null
  const first = recent[0].t.getTime()
  if (last.t.getTime() - first < TREND_MIN_SPAN_DAYS * DAY) return null

  // Fit in days from the first point, for numbers that stay well-sized.
  const xs = recent.map((d) => (d.t.getTime() - first) / DAY)
  const ys = recent.map((d) => d.best)
  const n = xs.length
  const mx = xs.reduce((a, b) => a + b, 0) / n
  const my = ys.reduce((a, b) => a + b, 0) / n
  let sxy = 0
  let sxx = 0
  let syy = 0
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my)
    sxx += (xs[i] - mx) ** 2
    syy += (ys[i] - my) ** 2
  }
  const slope = sxy / sxx
  const intercept = my - slope * mx
  const latest = median(ys.slice(-RECENT_DAYS))
  const end = intercept + slope * xs[n - 1]
  return {
    fitsRecent: Math.abs(end - latest) <= RECENT_TOLERANCE * latest,
    at: (t) => intercept + slope * ((t - first) / DAY),
    perDay: slope,
    r2: syy === 0 ? 0 : (sxy * sxy) / (sxx * syy),
    from: recent[0].t,
    to: last.t,
  }
}

/** Below this fit the days scatter too much for a line through them to predict anything. */
export const PREDICTION_MIN_R2 = 0.3
/** Whether a trend rises and fits well enough to predict from. */
const rising = (fit: Trend | null): fit is Trend =>
  fit != null && fit.perDay > 0 && fit.r2 >= PREDICTION_MIN_R2 && fit.fitsRecent

/** The furthest ahead a prediction looks. */
export const PREDICTION_MAX_DAYS = 30

export interface Prediction {
  t: Date
  value: number
}

/**
 * Where the trend puts a day's best a while ahead: "about 200 catches by
 * 26 Nov". Only for a rising trend that fits the days well enough, and
 * never further ahead than the data reaches back, up to a month.
 */
export function predict(fit: Trend | null): Prediction | null {
  if (!rising(fit)) return null
  const span = (fit.to.getTime() - fit.from.getTime()) / DAY
  const ahead = Math.min(PREDICTION_MAX_DAYS, Math.round(span))
  const t = new Date(fit.to.getTime() + ahead * DAY)
  return { t, value: fit.at(t.getTime()) }
}

/**
 * A goal on the chart: a "best" goal is a target for a day's best, so it
 * is a line across the chart. Mean and total goals measure something else
 * and are left off.
 */
export interface GoalLine {
  goal: Goal
  /** The target, in the chart's metric. */
  target: number
  /** Marked achieved, or the record already reaches it. */
  met: boolean
  /** When the trend reaches the target: null for a met goal, or when the trend says nothing. */
  eta: Date | null
}

/**
 * The trick's "best" goals as lines on the chart, read in `metric`
 * (through the rate for a goal set in the other one), each open one with
 * the day the trend reaches it. A goal for one hand gets no date, since
 * the trend runs through both hands' days.
 */
export function goalLines(
  goals: Goal[],
  metric: Metric,
  rate: TrickRate | undefined,
  fit: Trend | null,
  record: number | null,
): GoalLine[] {
  const lines: GoalLine[] = []
  for (const goal of goals) {
    if (goal.stat !== 'best' || goal.target == null || !goal.metric) continue
    const target =
      goal.metric === metric
        ? goal.target
        : metric === 'duration'
          ? estimatedSeconds(goal.target, rate)
          : estimatedCatches(goal.target, rate)
    if (target == null) continue
    const met = goal.achieved || (record != null && record >= target)
    lines.push({ goal, target, met, eta: met || goal.side ? null : goalEta(fit, target) })
  }
  return lines.sort((a, b) => a.target - b.target)
}

/**
 * The day a rising trend reaches `target`: "about 200 catches by 26 Nov".
 * Never before the last practised day, since the record has not got
 * there yet.
 */
export function goalEta(fit: Trend | null, target: number): Date | null {
  if (!rising(fit)) return null
  const atLast = fit.at(fit.to.getTime())
  const days = Math.max(0, (target - atLast) / fit.perDay)
  return new Date(fit.to.getTime() + Math.ceil(days) * DAY)
}

/** A record that has not moved for this long ... */
export const PLATEAU_MIN_DAYS = 21
/** ... over at least this many practised days, is a plateau. */
export const PLATEAU_MIN_SESSIONS = 4
/** Practice older than this is not a plateau, just a trick put aside. */
export const PLATEAU_MAX_IDLE_DAYS = 30

export interface Plateau {
  /** The day the record was last set. */
  since: Date
  record: number
  /** Days practised since then. */
  daysPractised: number
}

/**
 * Whether a trick has stopped moving: the record has stood for
 * {@link PLATEAU_MIN_DAYS} days over at least {@link PLATEAU_MIN_SESSIONS}
 * practised days, and those days are not climbing towards it either (the
 * later half's median is not clearly above the earlier half's). A cue to
 * change how it is practised. Null for a trick still moving, or one not
 * practised lately.
 */
export function plateau(days: DayBest[], now: Date = new Date()): Plateau | null {
  const last = days.at(-1)
  if (!last || now.getTime() - last.t.getTime() > PLATEAU_MAX_IDLE_DAYS * DAY) return null
  const setAt = days.findIndex((d) => d.record === last.record)
  const since = days[setAt].t
  const after = days.slice(setAt + 1)
  if (after.length < PLATEAU_MIN_SESSIONS) return null
  if (last.t.getTime() - since.getTime() < PLATEAU_MIN_DAYS * DAY) return null
  const half = after.length >> 1
  const early = median(after.slice(0, half).map((d) => d.best))
  const late = median(after.slice(after.length - half).map((d) => d.best))
  if (late > early * 1.1) return null
  return { since, record: last.record, daysPractised: after.length }
}
