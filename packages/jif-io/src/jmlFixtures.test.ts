import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { jmlToChoreo, parseJml } from './jml'

// Juggling Lab's own JML patterns (animator-core's fixtures/jml): each fits
// onto the beats of its siteswap, the one its <basepattern> gives or, where
// it has none Juggling Lab can read, the one its title names. Hand-edited
// patterns (Burke's, Clawing, Rubenstein's) keep throws a fraction of a beat
// off the grid; the others land on it. Bounced yo-yo and Multiplex name no
// siteswap.
const FIXTURES: { file: string; pattern?: string; period: number; hand0: string }[] = [
  { file: 'bounce-sync-4b2', pattern: '(4B,2)(2x,4)*', period: 8, hand0: 'left' },
  { file: 'burkes-barrage', period: 6, hand0: 'right' },
  { file: 'clawing-423', period: 6, hand0: 'right' },
  { file: 'eating-an-apple', period: 8, hand0: 'right' },
  { file: 'flash-333355500', period: 18, hand0: 'right' },
  { file: 'highlighted-balls', period: 2, hand0: 'right' },
  { file: 'martin', pattern: '[62]25', period: 6, hand0: 'right' },
  { file: 'multiplex-54-2022', pattern: '[54]2022', period: 10, hand0: 'right' },
  { file: 'rubensteins-revenge', period: 10, hand0: 'right' },
  { file: 'sync-44', pattern: '(4,4)', period: 2, hand0: 'left' },
  { file: 'sync-6x4-star', pattern: '(6x,4)*', period: 4, hand0: 'left' },
  { file: 'two-in-one-hand-tennis', period: 8, hand0: 'left' },
  { file: 'yo-yo', period: 4, hand0: 'right' },
]

const read = (file: string) =>
  parseJml(
    readFileSync(new URL(`../../animator-core/fixtures/jml/${file}.jml`, import.meta.url), 'utf8'),
  )

describe('jmlToChoreo on Juggling Lab patterns', () => {
  it.each(FIXTURES)('$file', ({ file, pattern, period, hand0 }) => {
    const c = jmlToChoreo(read(file), pattern)
    expect(c.doc.period).toBe(period)
    expect(c.hand0).toBe(hand0)
    expect(c.misfit).toBeLessThan(0.3)
    for (const slots of c.doc.events) expect(slots).toHaveLength(period / 2)
    expect(c.tempo).toBeGreaterThan(2)
    expect(c.tempo).toBeLessThan(8)
  })

  it('keeps the edited hand of the Yo-Yo, whose right hand throws (4,2)', () => {
    const { doc } = jmlToChoreo(read('yo-yo'))
    // the hand holding the yo-yo's top ball rides up above the other
    const tops = doc.events[1].map((e) => e.thr[2])
    expect(Math.max(...tops)).toBeGreaterThan(Math.max(...doc.events[0].map((e) => e.thr[2])))
  })
})
