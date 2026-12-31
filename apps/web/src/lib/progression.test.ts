import { describe, expect, it } from 'vitest'
import type { Goal, PracticeLog, TrickRate } from '../api/types'
import {
  dailyBests,
  dayRuns,
  goalEta,
  goalLines,
  logValue,
  plateau,
  predict,
  primaryMetric,
  trend,
} from './progression'

const rate: TrickRate = {
  catchesPerMinute: 120,
  source: 'pattern',
  pattern: 120,
  runs: null,
  runsMeasured: 0,
  manual: null,
  minSeconds: 10,
  minEstimateSeconds: 60,
}

const start = new Date(2026, 5, 1, 18, 0)
const at = (day: number, hour = 18) =>
  new Date(start.getFullYear(), start.getMonth(), start.getDate() + day, hour).toISOString()

const log = (
  day: number,
  value: number,
  fields: Partial<PracticeLog> = {},
  hour = 18,
): PracticeLog => ({
  id: `${day}-${value}-${hour}`,
  trickId: 't',
  sessionId: null,
  metric: 'catches',
  grain: 'observation',
  attempts: 1,
  sumValue: value,
  maxValue: value,
  minValue: value,
  side: null,
  prop: null,
  durationSeconds: null,
  pyramidRunId: null,
  pyramidRow: null,
  bestUnconfirmed: false,
  performedAt: at(day, hour),
  createdAt: at(day, hour),
  updatedAt: at(day, hour),
  ...fields,
})

describe('logValue', () => {
  it('reads a log in its own metric as logged', () => {
    expect(logValue(log(0, 50), 'catches', undefined)).toBe(50)
  })
  it('converts through the rate', () => {
    expect(logValue(log(0, 60, { metric: 'duration' }), 'catches', rate)).toBe(120)
    expect(logValue(log(0, 120), 'duration', rate)).toBe(60)
  })
  it("prefers a catches log's own time", () => {
    expect(logValue(log(0, 120, { durationSeconds: 75 }), 'duration', rate)).toBe(75)
  })
  it('gives null without a rate or below the floor', () => {
    expect(logValue(log(0, 60, { metric: 'duration' }), 'catches', undefined)).toBeNull()
    expect(logValue(log(0, 5, { metric: 'duration' }), 'catches', rate)).toBeNull()
  })
})

describe('dailyBests', () => {
  it('keeps the best of each day, oldest first, with the running record', () => {
    const days = dailyBests(
      [log(2, 30), log(0, 10), log(0, 25, {}, 9), log(1, 20)],
      'catches',
      undefined,
    )
    expect(days.map((d) => [d.best, d.record])).toEqual([
      [25, 25],
      [20, 25],
      [30, 30],
    ])
  })
  it('skips logs it cannot read in the metric', () => {
    expect(dailyBests([log(0, 60, { metric: 'duration' })], 'catches', undefined)).toEqual([])
  })
})

describe('dayRuns', () => {
  it('has every run of a day, but none that says nothing in the metric', () => {
    const logs = [log(0, 10), log(0, 30), log(0, 60, { metric: 'duration' }), log(2, 20)]
    const runs = dayRuns(logs, 'catches', undefined)
    expect(runs.map((r) => r.value)).toEqual([10, 30, 20])
    expect(new Set(runs.map((r) => r.t)).size).toBe(2)
  })
})

describe('primaryMetric', () => {
  it('is the metric most logs are in', () => {
    expect(primaryMetric([log(0, 1)])).toBe('catches')
    expect(
      primaryMetric([log(0, 1, { metric: 'duration' }), log(1, 1, { metric: 'duration' })]),
    ).toBe('duration')
    expect(primaryMetric([])).toBe('catches')
  })
})

/** A day best every `step` days over `n` days, from `f(i)`. */
const series = (n: number, f: (i: number) => number, step = 1) =>
  dailyBests(
    Array.from({ length: n }, (_, i) => log(i * step, f(i))),
    'catches',
    undefined,
  )

describe('trend and predict', () => {
  it('fits a straight line and extends it', () => {
    const fit = trend(series(10, (i) => 50 + 10 * i, 2))
    expect(fit?.perDay).toBeCloseTo(5)
    expect(fit?.r2).toBeCloseTo(1)
    const p = predict(fit)
    // 18 days of data: predict 18 days past the last.
    expect(p?.value).toBeCloseTo(140 + 5 * 18)
  })
  it('needs enough days over a long enough span', () => {
    expect(trend(series(4, (i) => i, 7))).toBeNull()
    expect(trend(series(10, (i) => i))).toBeNull()
  })
  it('only fits the recent days', () => {
    const old = log(0, 1000)
    const recent = Array.from({ length: 6 }, (_, i) => log(100 + 4 * i, 10 + i))
    const fit = trend(dailyBests([old, ...recent], 'catches', undefined))
    expect(fit?.from.getTime()).toBe(new Date(start.getFullYear(), 5, 101).getTime())
  })
  it('fits every day with an unbounded window', () => {
    const days = dailyBests(
      [log(0, 10), ...Array.from({ length: 6 }, (_, i) => log(200 + 4 * i, 10 + i))],
      'catches',
      undefined,
    )
    expect(trend(days, Infinity)?.from.getTime()).toBe(days[0].t.getTime())
  })
  it('predicts nothing when the line ends far from the recent days', () => {
    // A slow year, then a quick month: the line through all of it ends low.
    const slow = Array.from({ length: 50 }, (_, i) => log(i * 7, 30 + i * 0.2))
    const quick = Array.from({ length: 8 }, (_, i) => log(350 + i * 3, 60 + i * 15))
    const fit = trend(dailyBests([...slow, ...quick], 'catches', undefined), Infinity)
    expect(fit?.fitsRecent).toBe(false)
    expect(predict(fit)).toBeNull()
    expect(predict(trend(dailyBests([...slow, ...quick], 'catches', undefined)))).not.toBeNull()
  })
  it('predicts nothing for a falling or scattered trend', () => {
    expect(predict(trend(series(10, (i) => 100 - i, 2)))).toBeNull()
    expect(predict(trend(series(10, (i) => (i % 2 ? 10 : 100) + i * 0.1, 2)))).toBeNull()
  })
  it('looks at most a month ahead', () => {
    const p = predict(trend(series(20, (i) => 10 + i, 3)))
    const last = new Date(start.getFullYear(), 5, 1 + 57)
    expect(Math.round((p!.t.getTime() - last.getTime()) / 86_400_000)).toBe(30)
  })
})

describe('plateau', () => {
  const now = (day: number) => new Date(start.getFullYear(), 5, 1 + day, 20)

  it('flags a record that has stood over weeks of practice', () => {
    const days = series(10, (i) => (i === 2 ? 100 : 80 + (i % 3)), 4)
    const p = plateau(days, now(37))
    expect(p?.record).toBe(100)
    expect(p?.daysPractised).toBe(7)
  })
  it('is not a plateau while the record is recent', () => {
    expect(
      plateau(
        series(10, (i) => 10 + i, 4),
        now(37),
      ),
    ).toBeNull()
  })
  it('is not a plateau while the days climb towards the record', () => {
    const days = series(10, (i) => (i === 0 ? 200 : 50 + i * 15), 4)
    expect(plateau(days, now(37))).toBeNull()
  })
  it('is not a plateau for a trick put aside', () => {
    const days = series(10, (i) => (i === 2 ? 100 : 80), 4)
    expect(plateau(days, now(120))).toBeNull()
  })
  it('needs enough practice after the record', () => {
    const days = series(4, (i) => (i === 0 ? 100 : 80), 10)
    expect(plateau(days, now(31))).toBeNull()
  })
})

const goal = (fields: Partial<Goal>): Goal => ({
  id: 'g',
  trickId: 't',
  trick: { name: null, siteswap: '3' },
  description: null,
  metric: 'catches',
  stat: 'best',
  target: 100,
  side: null,
  prop: null,
  windowSessions: null,
  deadline: null,
  listId: null,
  milestone: false,
  achieved: false,
  achievedAt: null,
  createdAt: at(0),
  current: null,
  estimated: false,
  progress: 0,
  updatedAt: at(0),
  ...fields,
})

describe('goalEta', () => {
  // 50, 60, ... 140 over days 0..18: 5 a day.
  const fit = trend(series(10, (i) => 50 + 10 * i, 2))

  it('is the day the trend reaches the target', () => {
    const eta = goalEta(fit, 190)
    expect(Math.round((eta!.getTime() - fit!.to.getTime()) / 86_400_000)).toBe(10)
  })
  it('is never before the last practised day', () => {
    expect(goalEta(fit, 100)?.getTime()).toBe(fit!.to.getTime())
  })
  it('says nothing for a flat trend', () => {
    expect(goalEta(trend(series(10, () => 50, 2)), 100)).toBeNull()
  })
})

describe('goalLines', () => {
  const fit = trend(series(10, (i) => 50 + 10 * i, 2))

  it('draws best goals, lowest first, with a date for open ones', () => {
    const lines = goalLines(
      [goal({ id: 'b', target: 200 }), goal({ id: 'a', target: 120 })],
      'catches',
      undefined,
      fit,
      140,
    )
    expect(lines.map((l) => [l.goal.id, l.target, l.met, l.eta != null])).toEqual([
      ['a', 120, true, false],
      ['b', 200, false, true],
    ])
  })
  it('leaves out mean, total and custom goals', () => {
    const goals = [
      goal({ stat: 'mean' }),
      goal({ stat: 'total' }),
      goal({ metric: null, stat: null, target: null, description: 'x' }),
    ]
    expect(goalLines(goals, 'catches', undefined, fit, 0)).toEqual([])
  })
  it('converts a goal in the other metric through the rate', () => {
    const lines = goalLines([goal({ metric: 'duration', target: 120 })], 'catches', rate, null, 0)
    expect(lines[0].target).toBe(240)
    expect(goalLines([goal({ metric: 'duration' })], 'catches', undefined, null, 0)).toEqual([])
  })
  it('gives a one-handed goal no date', () => {
    expect(
      goalLines([goal({ target: 300, side: 'left' })], 'catches', undefined, fit, 0)[0].eta,
    ).toBeNull()
  })
})
