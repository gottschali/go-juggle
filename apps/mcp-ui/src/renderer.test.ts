import { describe, expect, it } from 'vitest'
import { createPlayerState, presetsForNotation, type PatternPayload } from './renderer'

const ladder531: PatternPayload = {
  notation: '531',
  info: {
    notation: '531',
    props: 3,
    period: 3,
    max_height: 5,
    is_prime: true,
    is_excited: false,
  },
  ladder: {
    period: 3,
    full_period: 6,
    beats: 6,
    throws: [
      { beat: 0, hand: 0, index: 0, height: 5, to: 1, prop: 0, orbit: 0 },
      { beat: 1, hand: 1, index: 0, height: 3, to: 0, prop: 1, orbit: 1 },
      { beat: 2, hand: 0, index: 0, height: 1, to: 1, prop: 2, orbit: 2 },
      { beat: 3, hand: 1, index: 0, height: 5, to: 0, prop: 2, orbit: 2 },
      { beat: 4, hand: 0, index: 0, height: 3, to: 1, prop: 1, orbit: 1 },
      { beat: 5, hand: 1, index: 0, height: 1, to: 0, prop: 0, orbit: 0 },
    ],
  },
}

describe('mcp-ui pattern player', () => {
  it('builds a solo simulation from ladder payload', () => {
    const state = createPlayerState(ladder531, 'cascade')
    expect(state.sim).not.toBeNull()
    expect(state.sim?.balls).toHaveLength(3)
    expect(state.bounds.maxZ).toBeGreaterThan(state.bounds.minZ)
  })

  it('falls back cleanly to parabolic mode for passing patterns', () => {
    const passing: PatternPayload = {
      ...ladder531,
      notation: '<3p|3p>',
      info: {
        ...ladder531.info,
        notation: '<3p|3p>',
        props: 6,
        flags: { Passing: true },
      },
      ladder: { ...ladder531.ladder, jugglers: 2 },
    }
    const state = createPlayerState(passing)
    expect(state.sim).toBeNull()
    expect(state.bounds.maxX).toBeGreaterThan(state.bounds.minX)
  })

  it('filters pattern-specific presets to matching notations', () => {
    const general = presetsForNotation('531').map((p) => p.value)
    expect(general).toContain('cascade')
    expect(general).not.toContain('factory')
    const for42 = presetsForNotation('42').map((p) => p.value)
    expect(for42).toContain('factory')
  })
})
