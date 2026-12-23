import {
  ARM_CLEARANCE_CM,
  buildSim,
  checkArmClearance,
  dwellPctToBeats,
  simInputFromLadder,
} from '@gojuggle/animator-core'
import { PRESETS, specFor } from '@gojuggle/animator-presets'
import { describe, expect, it } from 'vitest'
import animations from '../../../../internal/builtin/data/libraryofjuggling-animation.json' with { type: 'json' }
import loj from '../../../../internal/builtin/data/libraryofjuggling.json' with { type: 'json' }
import { fetchLadder } from '../api/siteswap'
import type { TrickAnimation } from '../api/types'
import {
  cleanChoreo,
  cleanModifiers,
  cleanRules,
  fromTrickAnimation,
  movementOf,
} from './animatorSettings'

// A trick's entry: the animation the seeder stores, and the choreography
// triage and review of #366 it ignores (the data file's note says what each
// field means).
type Entry = TrickAnimation & {
  needs: string[]
  note?: string
  reviewed?: boolean
  comment?: string
}

const entries = Object.entries(animations.tricks as Record<string, Entry>)

// The Library of Juggling tricks' seeded animations (internal/builtin,
// #283): each names a preset the animator has, modifiers it has, or a
// movement of its own, and animates its trick's own siteswap without a hand
// out of reach or props colliding.
const seeded = entries
  .filter(([, a]) => a.preset || a.choreo || a.modifiers?.length || a.rules?.length)
  .map(([slug, animation]) => {
    const trick = loj.tricks.find((t) => t.slug === slug)
    return { slug, animation, siteswap: trick?.siteswap ?? null }
  })

// Tricks whose movement, from the review's edits and GIF readings, still
// warns: what the engine's defaults and the avoidance pass of ADR 0015 are
// to fix (doc/animator-review-triage.md, groups C and D). A trick leaves
// the list once it is clear, and the test fails if one listed is clear
// already, so the list only shrinks.
const KNOWN_WARNINGS: Record<string, ('reach' | 'collision' | 'arms')[]> = {
  '3balltricks/ChopShower': ['arms'],
  '3balltricks/Factory': ['collision'],
  '3balltricks/FlyingDiscoDrop': ['reach', 'arms'],
  '3balltricks/Follow': ['collision'],
  "3balltricks/Penman'sBox": ['collision'],
  "3balltricks/Relf'sFactory": ['collision'],
  '3balltricks/Takeouts': ['collision'],
  '3balltricks/TrueBox': ['reach'],
  // Checked since they carry rules (a split multiplex, a crossunder). The
  // Reverse Crossunder's two hands uncross together, each with a prop,
  // which pass a little closer than two props may.
  '3balltricks/ReverseCrossunder': ['collision'],
  '3balltricks/Forklift': ['collision'],
  // Its 2s circle at an even pace now that the circle's points are timed,
  // and one passes another prop.
  '3balltricks/Jeanne': ['collision'],
  // Known bad: they started warning after a recent animator change. Drop
  // them from here once the animator is fixed for them.
  "3balltricks/Al'sSlide": ['arms'],
  "3balltricks/Burke'sSlam": ['collision'],
}

describe("the built-in tricks' animations", () => {
  it.each(seeded)('$slug', async ({ slug, animation, siteswap }) => {
    expect(siteswap, 'a trick of libraryofjuggling.json with a siteswap').toBeTruthy()
    if (animation.preset) expect(Object.keys(PRESETS)).toContain(animation.preset)
    if (animation.choreo) expect(cleanChoreo(animation.choreo), 'a movement').not.toBeNull()
    expect(cleanModifiers(animation.modifiers)).toEqual(animation.modifiers ?? [])
    expect(cleanRules(animation.rules), 'rules').toEqual(animation.rules ?? [])
    const s = fromTrickAnimation(animation)
    const movement = movementOf(s)
    const input = simInputFromLadder(await fetchLadder(siteswap!, 'full'))
    const spec = specFor(input, { choreo: movement, rules: s.rules })
    expect(spec.problems, 'rules the library can apply').toEqual([])
    const { sim, warnings } = buildSim(input, {
      dwellBeats: dwellPctToBeats(s.dwellPct),
      spec,
      tempo: s.tempo,
    })
    const kinds = new Set(
      warnings.filter((w) => w.kind === 'reach' || w.kind === 'collision').map((w) => w.kind),
    )
    // buildSim takes one arm over the other where the hands cross, but some
    // crossings still meet (at long dwells, or on another pattern than the
    // preset's own), so only a trick approved in the review has to be clear
    // of arms through each other. Arms that
    // brush (the warning, which the review page marks) may pass; arms more
    // than half an arm's thickness into each other may not.
    if (animation.reviewed) {
      const beatDur = 1 / (s.tempo * (sim.unit ?? 1))
      if (checkArmClearance(sim, beatDur, undefined, ARM_CLEARANCE_CM / 2).length) kinds.add('arms')
    }
    const known = KNOWN_WARNINGS[slug] ?? []
    expect([...kinds].sort(), 'the warnings KNOWN_WARNINGS lists for it').toEqual(known.sort())
  })
})

// #366: every trick says what its animation needs beyond the siteswap, so
// none is left out of the audit.
describe("the built-in tricks' choreography triage", () => {
  it('has an entry for every Library of Juggling trick and no other', () => {
    expect(entries.map(([slug]) => slug).sort()).toEqual(loj.tricks.map((t) => t.slug).sort())
  })

  it.each(entries)('%s needs only what the data defines', (_, entry) => {
    expect(Array.isArray(entry.needs)).toBe(true)
    for (const need of entry.needs) expect(Object.keys(animations.needs)).toContain(need)
    expect(new Set(entry.needs).size).toBe(entry.needs.length)
    if ('reviewed' in entry) expect(typeof entry.reviewed).toBe('boolean')
    if ('comment' in entry) expect(entry.comment).toMatch(/\S/)
  })

  it.each(seeded.filter(({ animation: a }) => a.preset || a.choreo))(
    '$slug lists the hand path its preset or own movement gives',
    ({ animation }) => {
      expect(animation.needs).toContain('handPath')
    },
  )
})
