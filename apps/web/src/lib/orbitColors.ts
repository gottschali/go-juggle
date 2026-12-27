import type { Ladder } from '../api/types'
import { orbitFallbackColor, orbitPalette } from '../colors'

// Orbit colours (see orbitPalette in src/colors.ts) follow light/dark mode.
// Shared by every component that colours throws by ball orbit (the siteswap
// diagram, the pattern preview) so the same orbit index reads the same
// everywhere.
const ORBIT_COLORS = orbitPalette

export function orbitColor(orbitIndex: number): string {
  return ORBIT_COLORS[orbitIndex % ORBIT_COLORS.length]
}

// A site orbit (landing permutation cycle) and an individual prop are not the
// same thing: a single-orbit pattern like 741 has one site orbit but four
// distinct props sharing it. propColor draws from the same categorical
// palette as orbitColor, indexed by prop identity instead of orbit index, so
// callers don't conflate the two when coloring by prop.
export function propColor(propIndex: number): string {
  return ORBIT_COLORS[propIndex % ORBIT_COLORS.length]
}

// A canvas cannot resolve CSS variables (the video tracker's overlay draws
// each ball's flight on one), so the palette entry has to be flattened to
// the computed color value the theme currently assigns.
export function propColorResolved(propIndex: number): string {
  const cssVar = propColor(propIndex)
  const name = cssVar.match(/^var\((.+)\)$/)?.[1]
  if (name && typeof window !== 'undefined') {
    const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
    if (value) return value
  }
  // mantine gray-6; only reachable outside a themed DOM (tests, SSR)
  return orbitFallbackColor
}

/**
 * Which of a pattern's orbits each orbit of a rotation of it is, given both
 * over their full period: orbits are numbered from the first beat, so a
 * rotation counts the same ones in another order. Undefined when the one is
 * no rotation of the other.
 */
export function orbitsOfRotation(pattern: Ladder, rotation: Ladder): number[] | undefined {
  const length = pattern.full_period
  if (rotation.full_period !== length || rotation.throws.length !== pattern.throws.length) return
  // Async hands take turns, so a rotation can swap them; a sync pair's stay.
  const sync = pattern.step === 2
  const site = (beat: number, hand: number, index = 0) =>
    `${beat % length}/${sync ? hand : ''}/${index}`
  const throws = new Map(pattern.throws.map((t) => [site(t.beat, t.hand, t.index), t]))
  for (let by = 0; by < length; by += pattern.step) {
    const orbits: number[] = []
    const fits = rotation.throws.every((r) => {
      const t = throws.get(site(r.beat + by, r.hand, r.index))
      if (t?.height !== r.height || (t.to === t.hand) !== (r.to === r.hand)) return false
      orbits[r.orbit] = t.orbit
      return true
    })
    if (fits) return orbits
  }
}
