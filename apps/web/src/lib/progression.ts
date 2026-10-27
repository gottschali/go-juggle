import type { Metric, PracticeLog, TrickRate } from '../api/types'
import { estimatedCatches, estimatedSeconds } from './rate'

/**
 * A trick's progression over time (#276): the best run of each day it was
 * practised, the record those days add up to, a trend through the recent
 * days and, when the trend says something, where it is heading. Plateau
 * detection reads the same series. All of it is computed from the logs
 * the client already has.
 */

const DAY = 86_400_000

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
 * trick's rate (#203). A catches log timed as well reads its own time.
 * Null when the log cannot be read that way (no rate, or a run too short
 * to convert).
 */
export function logValue(
  log: Pick<PracticeLog, 'metric' | 'maxValue' | 'durationSeconds'>,
  metric: Metric,
  rate: TrickRate | undefined,
): number | null {
  if (log.maxValue == null) return null
  if (log.metric === metric) return log.maxValue
  if (metric === 'duration') return log.durationSeconds ?? estimatedSeconds(log.maxValue, rate)
  return estimatedCatches(log.maxValue, rate)
}

const localDay = (iso: string) => {
  const d = new Date(iso)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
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
  for (const log of logs) {
    const value = logValue(log, metric, rate)
    if (value == null) continue
    const day = localDay(log.performedAt).getTime()
    byDay.set(day, Math.max(byDay.get(day) ?? -Infinity, value))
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
  /** The days the line was fitted to. */
  from: Date
  to: Date
}

/** How far back the trend looks: progress is not linear over months, so fit the recent part. */
export const TREND_WINDOW_DAYS = 60
/** The trend needs this many practised days in the window ... */
export const TREND_MIN_DAYS = 5
/** ... spread over at least this long. */
export const TREND_MIN_SPAN_DAYS = 14

/** The trend through the last {@link TREND_WINDOW_DAYS} days of practice, or null with too little data. */
export function trend(days: DayBest[]): Trend | null {
  const last = days.at(-1)
  if (!last) return null
  const recent = days.filter((d) => last.t.getTime() - d.t.getTime() <= TREND_WINDOW_DAYS * DAY)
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
  return {
    at: (t) => intercept + slope * ((t - first) / DAY),
    perDay: slope,
    r2: syy === 0 ? 0 : (sxy * sxy) / (sxx * syy),
    from: recent[0].t,
    to: last.t,
  }
}

/** Below this fit the days scatter too much for a line through them to predict anything. */
export const PREDICTION_MIN_R2 = 0.3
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
  if (!fit || fit.perDay <= 0 || fit.r2 < PREDICTION_MIN_R2) return null
  const span = (fit.to.getTime() - fit.from.getTime()) / DAY
  const ahead = Math.min(PREDICTION_MAX_DAYS, Math.round(span))
  const t = new Date(fit.to.getTime() + ahead * DAY)
  return { t, value: fit.at(t.getTime()) }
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

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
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
