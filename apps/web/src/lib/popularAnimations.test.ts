import { buildSim, dwellPctToBeats, simInputFromLadder } from '@gojuggle/animator-core'
import { specFor } from '@gojuggle/animator-presets'
import { PROPS } from '@gojuggle/animator-three'
import { describe, expect, it } from 'vitest'
import records from '../../../../internal/builtin/data/jugglingrecords.json' with { type: 'json' }
import { fetchLadder } from '../api/siteswap'
import type { TrickAnimation } from '../api/types'
import type { PropKind } from './props'
import {
  ANIMATOR_DEFAULTS,
  fromTrickAnimation,
  motionSettingsOf,
  toTrickAnimation,
  type AnimatorSettings,
} from './animatorSettings'

interface Entry {
  siteswap: string
  prop?: PropKind
  name?: string
  animation?: TrickAnimation
}

// The kinds of warning a siteswap animates with.
const problemsOf = async (siteswap: string, s: AnimatorSettings) => {
  const input = simInputFromLadder(await fetchLadder(siteswap, 'full'))
  const spec = specFor(input, motionSettingsOf(s))
  expect(spec.problems).toEqual([])
  const { warnings } = buildSim(input, {
    dwellBeats: dwellPctToBeats(s.dwellPct),
    spec,
    tempo: s.tempo,
  })
  return new Set(warnings.map((w) => w.kind))
}

// The popular club and ring tricks of juggling-records.com thrown their own
// way (#515): each spins as its seeded animation says, and animates its
// siteswap with no warning the plain siteswap does not have (two of an 8's
// props pass a little close however they spin).
const variants = (records as Entry[]).filter((e) => e.animation)

describe('the popular club and ring tricks', () => {
  it.each(variants)('$prop $siteswap: $name', async ({ siteswap, prop, animation }) => {
    const s = fromTrickAnimation(animation, prop)
    expect(PROPS[s.prop].turning, 'a prop that spins').toBeDefined()
    expect(toTrickAnimation(s, prop)).toEqual(animation)
    const plain = await problemsOf(siteswap, ANIMATOR_DEFAULTS)
    for (const kind of await problemsOf(siteswap, s)) expect([...plain]).toContain(kind)
  })
})
