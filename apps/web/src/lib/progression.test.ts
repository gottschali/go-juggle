import { describe, expect, it } from 'vitest'
import type { PracticeLog, TrickRate } from '../api/types'
import { dailyBests, logValue, plateau, predict, primaryMetric, trend } from './progression'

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
  durationSeconds: null,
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

describe('primaryMetric', () => {
  it('is the metric most logs are in', () => {
    expect(primaryMetric([log(0, 1)])).toBe('catches')
    expect(primaryMetric([log(0, 1, { metric: 'duration' }), log(1, 1, { metric: 'duration' })]))
      .toBe('duration')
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
    expect(plateau(series(10, (i) => 10 + i, 4), now(37))).toBeNull()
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
