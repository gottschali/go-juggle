import { parseVanillaThrows } from './siteswapNotation'

// Basic properties of a vanilla throw sequence, computed in the page where a
// drag or a game cannot wait on the Go library. The Siteswap Explorer's moves
// (swaps, repeats, derivation, fill) live in pkg/siteswap.

// ---------------------------------------------------------------------------
// Basic siteswap properties
// ---------------------------------------------------------------------------

/** Landing permutation: beat i's throw lands on beat (i + t[i]) mod period. */
export function landingPermutation(throws: number[]): number[] {
  return throws.map((height, i) => (i + height) % throws.length)
}

/** A sequence is a valid siteswap iff its landing map is a permutation. */
export function isValidVanilla(throws: number[]): boolean {
  if (throws.length === 0) return false
  const seen = new Array<boolean>(throws.length).fill(false)
  for (const p of landingPermutation(throws)) {
    if (seen[p]) return false
    seen[p] = true
  }
  return true
}

/**
 * The throw heights of a valid plain siteswap ("531"), worked out here, or
 * null for anything else: another notation, a pattern that doesn't juggle,
 * or a letter past o, which the engine reads its own way. For a page that
 * shows plain patterns without loading the wasm module.
 */
export function plainSiteswap(pattern: string): number[] | null {
  const trimmed = pattern.trim()
  if (!/^[0-9a-o]+$/.test(trimmed)) return null
  const throws = parseVanillaThrows(trimmed)
  return throws && isValidVanilla(throws) ? throws : null
}

/** What is wrong with a throw sequence that is not a siteswap, as beats of the period. */
export interface ArcProblems {
  /** Throws that land on the same beat as another. */
  arcs: number[]
  /** Beats nothing lands on, though a throw is due from them. */
  empty: number[]
}

/**
 * Where a sequence stops being a siteswap: the throws that land together and
 * the beats left with nothing to throw (776: the 7 and the 6 both land on
 * beat 2, and nothing lands on beat 0). Both empty for a valid siteswap.
 */
export function cycleProblems(throws: number[]): ArcProblems {
  const landing = landingPermutation(throws)
  const counts = new Array<number>(throws.length).fill(0)
  for (const site of landing) counts[site]++
  return {
    arcs: landing.flatMap((site, beat) => (counts[site] > 1 ? [beat] : [])),
    empty: counts.flatMap((count, site) => (count === 0 ? [site] : [])),
  }
}

/** Average of the throws; an integer for valid patterns. */
export function ballCount(throws: number[]): number {
  return throws.reduce((sum, height) => sum + height, 0) / throws.length
}

export interface OrbitInfo {
  /** Cycles of the landing permutation, each a list of beat indices. */
  orbits: number[][]
  /** Index into `orbits` for every beat. */
  beatOrbit: number[]
}

/** Decomposes the landing permutation into its cycles (ball orbits). */
export function orbitsOf(throws: number[]): OrbitInfo {
  const perm = landingPermutation(throws)
  const n = throws.length
  const seen = new Array<boolean>(n).fill(false)
  const orbits: number[][] = []
  const beatOrbit = new Array<number>(n).fill(-1)
  for (let start = 0; start < n; start++) {
    if (seen[start]) continue
    const cycle: number[] = []
    let beat = start
    while (!seen[beat]) {
      seen[beat] = true
      beatOrbit[beat] = orbits.length
      cycle.push(beat)
      beat = perm[beat]
    }
    orbits.push(cycle)
  }
  return { orbits, beatOrbit }
}

/** Lexicographic comparison of two equal-length throw sequences. */
export function compareThrows(a: number[], b: number[]): number {
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i] - b[i]
  }
  return 0
}

/**
 * Canonical rotation: the lexicographically largest rotation, matching the
 * usual convention of writing patterns starting at the highest throw ("531").
 */
export function canonicalRotation(throws: number[]): number[] {
  let best = throws
  for (let r = 1; r < throws.length; r++) {
    const rotated = throws.slice(r).concat(throws.slice(0, r))
    if (compareThrows(rotated, best) > 0) best = rotated
  }
  return best.slice()
}
