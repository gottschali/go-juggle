import { buildSim, dwellPctToBeats, simInputFromLadder } from '@gojuggle/animator-core'
import { PRESETS } from '@gojuggle/animator-presets'
import { describe, expect, it } from 'vitest'
import animations from '../../../../internal/builtin/data/libraryofjuggling-animation.json' with { type: 'json' }
import loj from '../../../../internal/builtin/data/libraryofjuggling.json' with { type: 'json' }
import { fetchLadder } from '../api/siteswap'
import { fromTrickAnimation } from './animatorSettings'

// The Library of Juggling tricks' seeded animations (internal/builtin,
// #283): each names a preset the animator has, and animates its trick's
// own siteswap without a hand out of reach or props colliding.
const seeded = Object.entries(animations.tricks).map(([slug, animation]) => {
  const trick = loj.tricks.find((t) => t.slug === slug)
  return { slug, animation, siteswap: trick?.siteswap ?? null }
})

describe("the built-in tricks' animations", () => {
  it.each(seeded)('$slug', async ({ animation, siteswap }) => {
    expect(siteswap, 'a trick of libraryofjuggling.json with a siteswap').toBeTruthy()
    expect(Object.keys(PRESETS)).toContain(animation.preset)
    const s = fromTrickAnimation(animation)
    const preset = PRESETS[s.preset]
    const { warnings } = buildSim(simInputFromLadder(await fetchLadder(siteswap!, 'full')), {
      dwellBeats: dwellPctToBeats(s.dwellPct),
      choreo: preset.fn,
      choreoPeriod: preset.period,
      tempo: s.tempo,
    })
    expect(warnings.filter((w) => w.kind === 'reach' || w.kind === 'collision')).toEqual([])
  })
})
