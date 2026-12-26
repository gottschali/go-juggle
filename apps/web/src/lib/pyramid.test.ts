import { describe, expect, it } from 'vitest'
import {
  activeRow,
  coachAdvice,
  generatePyramid,
  lowerRemainingRows,
  lowerTarget,
  recordAttempt,
  rowProgress,
  rowStatus,
  runFinished,
  storedSettings,
  type PyramidRunState,
} from './pyramid'

const catches = (rows: { catches: number }[]) => rows.map((r) => r.catches)

describe('generatePyramid', () => {
  it('spaces the rows geometrically from a tenth of the best to the best', () => {
    const rows = generatePyramid(5, 100)
    expect(catches(rows)).toEqual([10, 18, 32, 56, 100])
    expect(rows.map((r) => r.reps)).toEqual([10, 7, 5, 3, 1])
  })

  it('starts at one round of the props at 0%', () => {
    expect(catches(generatePyramid(5, 100, { startPercent: 0 }))).toEqual([5, 11, 22, 47, 100])
  })

  it('grows from the base to the top', () => {
    for (const [props, best] of [
      [3, 20],
      [5, 100],
      [7, 41],
      [3, 1000],
    ]) {
      const c = catches(generatePyramid(props, best, { startPercent: 20 }))
      for (let i = 1; i < c.length; i++) expect(c[i]).toBeGreaterThanOrEqual(c[i - 1])
      expect(c[0]).toBeLessThan(c[c.length - 1])
    }
  })

  it('puts the target on the top row', () => {
    expect(generatePyramid(3, 50).at(-1)!.catches).toBe(50)
    expect(generatePyramid(3, 50, { improvementPercent: 20 }).at(-1)!.catches).toBe(60)
    expect(generatePyramid(3, 50, { improvementPercent: -10 }).at(-1)!.catches).toBe(45)
  })

  it('keeps every row at one catch per prop or more', () => {
    for (const row of generatePyramid(7, 30, { startPercent: 0 }))
      expect(row.catches).toBeGreaterThanOrEqual(7)
  })

  it('rounds to whole rounds of the props when asked', () => {
    for (const row of generatePyramid(3, 100, { roundToProps: true, startPercent: 10 }))
      expect(row.catches % 3).toBe(0)
  })

  it('still lays out a pyramid from a best below the props', () => {
    const rows = generatePyramid(5, 2)
    expect(rows).toHaveLength(5)
    for (const row of rows) expect(row.catches).toBe(5)
  })

  it('starts below the target when the start share would reach it', () => {
    const rows = generatePyramid(3, 10, { startPercent: 50, improvementPercent: -50 })
    expect(rows[0].catches).toBeLessThanOrEqual(rows.at(-1)!.catches)
  })
})

const run = (strict = false): PyramidRunState => ({
  rows: [
    { catches: 5, reps: 3 },
    { catches: 10, reps: 2 },
    { catches: 20, reps: 1 },
  ],
  strict,
  result: [],
})

const play = (r: PyramidRunState, attempts: boolean[]) =>
  attempts.reduce((acc, made) => recordAttempt(acc, made), r)

describe('a run', () => {
  it('counts a drop as a missed rep and carries on', () => {
    const r = play(run(), [true, false, true])
    expect(rowProgress(r, 0)).toBe(3)
    expect(activeRow(r)).toBe(1)
    expect([0, 1, 2].map((i) => rowStatus(r, i))).toEqual(['done', 'now', 'next'])
  })

  it('restarts the row on a drop in strict mode', () => {
    const r = play(run(true), [true, true, false, true])
    expect(rowProgress(r, 0)).toBe(1)
    expect(activeRow(r)).toBe(0)
    expect(rowStatus(r, 2)).toBe('locked')
  })

  it('finishes once every row is done, and takes no more attempts', () => {
    const r = play(run(), [true, true, true, true, true, false])
    expect(runFinished(r)).toBe(true)
    expect(recordAttempt(r, true)).toBe(r)
    expect(r.result.map((x) => x.attempts.length)).toEqual([3, 2, 1])
  })
})

describe('coachAdvice', () => {
  it('suggests lowering after a row below the target accuracy', () => {
    const r = play(run(), [true, false, false])
    expect(coachAdvice(r, 80)).toEqual({ kind: 'row', row: 0, accuracy: 1 / 3 })
  })

  it('stays quiet in the middle of a row', () => {
    const r = play(run(), [true, false, false, true])
    expect(coachAdvice(r, 80)).toBeNull()
  })

  it('stays quiet after an accurate row', () => {
    expect(coachAdvice(play(run(), [true, true, true]), 80)).toBeNull()
  })

  it('judges the whole run at the end', () => {
    const r = play(run(), [true, true, true, false, false, false])
    expect(coachAdvice(r, 80)).toEqual({ kind: 'overall', accuracy: 0.5 })
  })
})

describe('lowering', () => {
  it('lowers only the rows not started', () => {
    const r = lowerRemainingRows(play(run(), [true, true, true]), 3)
    expect(catches(r.rows)).toEqual([5, 9, 18])
  })

  it('lowers the next pyramid by ten points of improvement', () => {
    expect(lowerTarget(null).improvementPercent).toBe(-10)
    expect(lowerTarget({ improvementPercent: 20, strictDrops: true })).toEqual({
      improvementPercent: 10,
      strictDrops: true,
    })
    expect(lowerTarget({ improvementPercent: -45 }).improvementPercent).toBe(-50)
  })
})

describe('storedSettings', () => {
  it('keeps only what differs from the defaults', () => {
    expect(storedSettings({ startPercent: 10, targetAccuracy: 90, strictDrops: false })).toEqual({
      targetAccuracy: 90,
    })
  })
})
