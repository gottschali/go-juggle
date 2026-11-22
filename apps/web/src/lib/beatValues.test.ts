import { describe, expect, it } from 'vitest'
import type { Analysis, UnseenThrow } from '@gojuggle/video-tracker-core'
import { allThrows, beatValues } from './beatValues'

const thr = (beat: number | undefined, value: number | undefined) =>
  ({ beat, value }) as Analysis['throws'][number]

describe('beatValues', () => {
  it('puts each value on its beat and 0 where no throw was seen', () => {
    expect(beatValues([thr(3, 5), thr(4, 5), thr(6, 4)])).toEqual({
      first: 3,
      values: [5, 5, 0, 4],
    })
  })
  it('skips throws without a beat or a value', () => {
    expect(beatValues([thr(undefined, 3), thr(2, undefined), thr(1, 3)])).toEqual({
      first: 1,
      values: [3],
    })
  })
  it('is empty with nothing to place', () => {
    expect(beatValues([])).toEqual({ first: 0, values: [] })
  })
  it('puts the 1s and 2s read off the beat among the flights', () => {
    const held = { beat: 2, value: 2 } as UnseenThrow
    expect(
      beatValues(allThrows({ throws: [thr(0, 5), thr(1, 5), thr(3, 5)], unseen: [held] })),
    ).toEqual({ first: 0, values: [5, 5, 2, 5] })
  })
})
