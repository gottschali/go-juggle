import { describe, expect, it } from 'vitest'
import { lastRunEnd } from './runs'

describe('lastRunEnd', () => {
  it('opens on the last seconds of the last run and a moment after', () => {
    const runs = [
      { start: 2, end: 9 },
      { start: 14.2, end: 40.3 },
    ]
    expect(lastRunEnd(runs, 60)).toEqual([35, 42])
  })

  it('starts no earlier than a short run does', () => {
    expect(lastRunEnd([{ start: 20.4, end: 23.5 }], 60)).toEqual([20, 25])
  })

  it('ends with the replay when the run goes on to its end', () => {
    expect(lastRunEnd([{ start: 3, end: 30.2 }], 30.4)).toEqual([25, 31])
  })

  it('has nothing to open on without a run', () => {
    expect(lastRunEnd([], 60)).toBeUndefined()
  })
})
