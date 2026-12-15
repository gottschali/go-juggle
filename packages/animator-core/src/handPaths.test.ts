import { describe, expect, it } from 'vitest'
import { specFromChoreo } from './choreoDoc'
import { drawPaths, handPaths, handPathSvg, projectPoint } from './handPaths'
import { buildSim } from './sim'
import { CASCADE_3 } from './testInputs'
import type { ChoreoFn } from './types'

const cascade: ChoreoFn = (hand) => {
  const s = hand === 0 ? 1 : -1
  return { thr: [s * 7, 0, 100], cat: [s * 33, 0, 100], carryVia: [], emptyVia: [[s * 22, 0, 108]] }
}
const { sim } = buildSim(CASCADE_3, {
  dwellBeats: 1.3,
  spec: specFromChoreo(CASCADE_3, cascade, 2),
  tempo: 4,
})

describe('hand paths', () => {
  it('sample one period of each hand, holding and empty in turn', () => {
    const paths = handPaths(sim, 0.25, 100)
    expect(paths.len).toBe(sim.pathLen)
    expect(paths.hands[0]).toHaveLength(101)
    expect(new Set(paths.hands[0].map((s) => s.holding))).toEqual(new Set([true, false]))
  })

  it('look from the front as the animator does, the right hand on the left', () => {
    expect(projectPoint([30, 5, 100], 'front')).toEqual([-30, 100])
    expect(projectPoint([30, 5, 100], 'top')).toEqual([-30, -5])
    expect(projectPoint([30, 5, 100], 'side')).toEqual([5, 100])
    const d = drawPaths(handPaths(sim, 0.25), 'front')
    const xs = (h: number) => d.hands[h].runs.flatMap((r) => r.pts.map((p) => p[0]))
    expect(Math.max(...xs(0))).toBeLessThan(0)
    expect(Math.min(...xs(1))).toBeGreaterThan(0)
  })

  it('a cascade never stands still', () => {
    expect(drawPaths(handPaths(sim, 0.25), 'front').hands.every((h) => h.still.length === 0)).toBe(
      true,
    )
  })

  it('write a standalone SVG', () => {
    const svg = handPathSvg(handPaths(sim, 0.25), { title: '3 x cascade' })
    expect(svg).toMatch(/^<svg xmlns/)
    expect(svg).toContain('3 x cascade')
    expect(svg).toContain('<polyline')
  })
})
