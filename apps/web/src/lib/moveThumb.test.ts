import type { Rule } from '@gojuggle/animator-core'
import type { MotionSettings } from '@gojuggle/animator-presets'
import { describe, expect, it } from 'vitest'
import { previewMotion } from './libraryTiles'
import { moveThumb, type ThumbRun } from './moveThumb'
import { vanillaInput } from './patternPreview'

const tempo = 4
const sim = (heights: number[], motion: MotionSettings = {}) =>
  previewMotion(vanillaInput(heights), { preset: 'cascade', ...motion }, 60, tempo)
const opts = { beatDur: 1 / tempo, view: 'front' as const, aspect: 72 / 44 }

/** Which way (in x) the longest run the hand holds a prop along goes: 1 rightwards, -1 leftwards. */
function carryWay(runs: ThumbRun[]) {
  const [run] = runs.filter((r) => r.holding).sort((a, b) => b.pts.length - a.pts.length)
  return Math.sign(run.pts[run.pts.length - 1][0] - run.pts[0][0])
}

describe('moveThumb', () => {
  it('has no picture for a move that changes no path', () => {
    const cascade = sim([3])
    const thumb = moveThumb(cascade, sim([3]), opts)
    expect(thumb.moved).toBe(false)
    expect(thumb.hands.flatMap((h) => h.arrows)).toEqual([])
  })

  it('draws all of it, with arrows on both hands, without a base to compare with', () => {
    const thumb = moveThumb(sim([3]), null, opts)
    expect(thumb.moved).toBe(true)
    for (const hand of thumb.hands) expect(hand.arrows.length).toBeGreaterThan(0)
    expect(thumb.props).toHaveLength(3)
  })

  it('shows Reverse carrying the props the other way round', () => {
    const cascade = moveThumb(sim([3]), null, opts)
    const reverse = moveThumb(sim([3], { modifiers: ['reverse'] }), sim([3]), opts)
    expect(reverse.moved).toBe(true)
    for (const h of [0, 1]) {
      expect(carryWay(reverse.hands[h].runs)).toBe(-carryWay(cascade.hands[h].runs))
      expect(reverse.hands[h].arrows.length).toBeGreaterThan(0)
    }
  })

  it('draws only the throws a move is on as moved', () => {
    const rules: Rule[] = [{ select: { height: 4 }, mods: [{ id: 'middlecolumn' }] }]
    const thumb = moveThumb(sim([4, 4, 1], { rules }), sim([4, 4, 1]), opts)
    expect(thumb.moved).toBe(true)
    const runs = thumb.hands.flatMap((h) => h.runs)
    expect(runs.some((r) => r.moved)).toBe(true)
    expect(runs.some((r) => !r.moved)).toBe(true)
    expect(thumb.props.flat().some((r) => r.moved)).toBe(true)
  })
})
