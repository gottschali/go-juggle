import { orbitPalette } from '../colors'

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
