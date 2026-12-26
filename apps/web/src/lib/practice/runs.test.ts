import { describe, expect, it } from 'vitest'
import { lastDrop } from './runs'

describe('lastDrop', () => {
  const runs = [
    { start: 2, end: 9 },
    { start: 14.2, end: 50.3 },
  ]

  it('opens on the last seconds of the last run and a moment after', () => {
    expect(lastDrop({ runs, lastEnd: 50.3 }, 60, 10)).toEqual([45, 52])
  })

  it('holds a short attempt after the last run, and the end of that run', () => {
    expect(lastDrop({ runs, lastEnd: 56.5 }, 60, 10)).toEqual([45, 58])
  })

  it('leaves out a run that ended long before the last attempt', () => {
    expect(lastDrop({ runs: [runs[0]], lastEnd: 56.5 }, 60, 10)).toEqual([51, 58])
  })

  it('ends with the replay when the juggling goes on to its end', () => {
    expect(lastDrop({ runs: [{ start: 3, end: 30.2 }], lastEnd: 30.2 }, 30.4, 10)).toEqual([25, 31])
  })

  it('opens on nothing that ended long before Stop', () => {
    expect(lastDrop({ runs, lastEnd: 50.3 }, 71, 10)).toBeUndefined()
    expect(lastDrop({ runs, lastEnd: 50.3 }, 71, 15)).toEqual([45, 52])
  })

  it('has nothing to open on without an attempt', () => {
    expect(lastDrop({ runs: [] }, 60, 10)).toBeUndefined()
  })
})
