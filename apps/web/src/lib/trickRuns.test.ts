import { expect, it } from 'vitest'
import { practiceLogs } from '../../.storybook/msw-handlers'
import type { PracticeLog } from '../api/types'
import { runsByTrick } from './trickRuns'

let n = 0
const log = (trickId: string, value: number, more: Partial<PracticeLog> = {}): PracticeLog => ({
  ...practiceLogs[0],
  id: `log-${n++}`,
  trickId,
  sumValue: value,
  maxValue: value,
  minValue: value,
  ...more,
})
const propOf = (l: PracticeLog) => l.prop

it('adds up the runs of each trick, in the order they were first juggled', () => {
  const [cascade, box] = runsByTrick([log('3', 10), log('531', 9), log('3', 30)], propOf)
  expect(cascade).toMatchObject({ metric: 'catches', values: [10, 30], best: 30, mean: 20 })
  expect(cascade.total).toBe(40)
  expect(box.values).toEqual([9])
})

it('keeps props apart, and leaves a time out of a count', () => {
  const runs = runsByTrick(
    [
      log('3', 10, { prop: 'balls' }),
      log('3', 6, { prop: 'clubs' }),
      log('3', 14, { prop: 'balls' }),
      log('3', 60, { prop: 'balls', metric: 'duration' }),
    ],
    propOf,
  )
  expect(runs.map((r) => r.values)).toEqual([[10, 14, null], [6]])
  expect(runs[0].mean).toBe(12)
})

it('does not call a run the best before the juggler confirmed it', () => {
  const [runs] = runsByTrick([log('3', 20), log('3', 90, { bestUnconfirmed: true })], propOf)
  expect(runs).toMatchObject({ values: [20, 90], best: 20, mean: 55 })
})
