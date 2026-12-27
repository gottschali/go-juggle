import { describe, expect, it } from 'vitest'
import type { PracticeLog } from '../api/types'
import { highestUnconfirmed } from './newBests'

const log = (id: string, maxValue: number, over: Partial<PracticeLog> = {}) =>
  ({
    id,
    trickId: '441',
    metric: 'catches',
    prop: null,
    maxValue,
    bestUnconfirmed: true,
    ...over,
  }) as PracticeLog

describe('highestUnconfirmed', () => {
  it('asks once per trick, metric and prop, about the highest', () => {
    const logs = [
      log('a', 60),
      log('b', 70),
      log('c', 65),
      log('d', 90, { bestUnconfirmed: false }),
      log('e', 20, { metric: 'duration' }),
      log('f', 30, { prop: 'clubs' }),
      log('g', 12, { trickId: '531' }),
    ]
    expect(highestUnconfirmed(logs).map((l) => l.id)).toEqual(['b', 'e', 'f', 'g'])
  })

  it('asks nothing without one', () => {
    expect(highestUnconfirmed([log('a', 60, { bestUnconfirmed: false })])).toEqual([])
  })
})
