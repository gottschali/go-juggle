// Orbit colours sourced from the Mantine theme so they follow light/dark mode.
// Shared by every component that colours throws by ball orbit (ladder diagram,
// permutation circle, arc timeline) so the same orbit index reads the same
// everywhere.
export const ORBIT_COLORS = [
  'var(--mantine-color-blue-5)',
  'var(--mantine-color-red-5)',
  'var(--mantine-color-green-6)',
  'var(--mantine-color-orange-5)',
  'var(--mantine-color-grape-5)',
  'var(--mantine-color-teal-5)',
  'var(--mantine-color-yellow-5)',
  'var(--mantine-color-pink-5)',
  'var(--mantine-color-cyan-5)',
  'var(--mantine-color-lime-6)',
  'var(--mantine-color-indigo-5)',
  'var(--mantine-color-violet-5)',
]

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

// Some consumers (the passist animation widget feeds prop colors into
// three.js materials) cannot resolve CSS variables, so the palette entry has
// to be flattened to the computed color value the theme currently assigns.
export function propColorResolved(propIndex: number): string {
  const cssVar = propColor(propIndex)
  const name = cssVar.match(/^var\((.+)\)$/)?.[1]
  if (name && typeof window !== 'undefined') {
    const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
    if (value) return value
  }
  // mantine gray-6; only reachable outside a themed DOM (tests, SSR)
  return '#868e96'
}
