import { describe, expect, it } from 'vitest'
import type { Analysis } from '@gojuggle/video-tracker-core'
import { rhythmSchedule } from './rhythmSchedule'

const thr = (t: number, beat: number | undefined, value: number | undefined) =>
  ({ t, beat, value }) as Analysis['throws'][number]

const uneven = [thr(10, 4, 5), thr(10.3, 5, 5), thr(10.5, 6, 5), thr(11.1, 8, 4)]

describe('rhythmSchedule', () => {
  it('ticks at the times the throws were made', () => {
    expect(rhythmSchedule(uneven, 0.3, 'juggled').map((t) => t.atMs)).toEqual([0, 300, 500, 1100])
  })

  it('ticks on an even beat, a gap where a beat had no throw', () => {
    expect(rhythmSchedule(uneven, 0.3, 'even').map((t) => t.atMs)).toEqual([0, 300, 600, 1200])
  })

  it('ticks a throw whose value was not read as a 0', () => {
    expect(rhythmSchedule([thr(1, 0, undefined)], 0.3, 'juggled')).toEqual([{ atMs: 0, value: 0 }])
  })

  it('has no even beat without the beat length or the beats', () => {
    expect(rhythmSchedule(uneven, undefined, 'even')).toEqual([])
    expect(rhythmSchedule([thr(1, undefined, 3)], 0.3, 'even')).toEqual([])
  })

  it('is empty without throws', () => {
    expect(rhythmSchedule([], 0.3, 'juggled')).toEqual([])
  })
})
