import { describe, expect, it } from 'vitest'
import {
  ballCount,
  canonicalRotation,
  canSwapSites,
  deriveSteps,
  enumeratePatterns,
  fillGraph,
  formatThrows,
  idOf,
  isValidVanilla,
  landingPermutation,
  makeNode,
  orbitsOf,
  parseVanillaThrows,
  repeatPattern,
  siteDistance,
  swapPath,
  swapSites,
  withEdge,
  withNode,
  type PatternGraph,
} from './siteswapExplorer'

describe('parseVanillaThrows', () => {
  it('parses digit notation', () => {
    expect(parseVanillaThrows('531')).toEqual([5, 3, 1])
  })

  it('parses letters as heights >= 10', () => {
    expect(parseVanillaThrows('b1')).toEqual([11, 1])
  })

  it('is case-insensitive', () => {
    expect(parseVanillaThrows('B1')).toEqual([11, 1])
  })

  it('rejects multiplex and sync notation', () => {
    expect(parseVanillaThrows('[33]')).toBeNull()
    expect(parseVanillaThrows('(4,4)')).toBeNull()
  })

  it('rejects empty input', () => {
    expect(parseVanillaThrows('  ')).toBeNull()
  })
})

describe('formatThrows', () => {
  it('round-trips digits and letters', () => {
    expect(formatThrows([5, 3, 1])).toBe('531')
    expect(formatThrows([11, 1])).toBe('b1')
  })
})

describe('validity and properties', () => {
  it('accepts valid patterns', () => {
    expect(isValidVanilla([5, 3, 1])).toBe(true)
    expect(isValidVanilla([4, 4, 1])).toBe(true)
    expect(isValidVanilla([3])).toBe(true)
  })

  it('rejects landing collisions', () => {
    expect(isValidVanilla([5, 4, 3])).toBe(false)
    expect(isValidVanilla([4, 3])).toBe(false)
  })

  it('computes the ball count as the average', () => {
    expect(ballCount([5, 3, 1])).toBe(3)
    expect(ballCount([9, 7, 5, 3, 1])).toBe(5)
  })

  it('computes the landing permutation', () => {
    expect(landingPermutation([5, 3, 1])).toEqual([2, 1, 0])
  })
})

describe('orbitsOf', () => {
  it('decomposes 531 into two orbits', () => {
    const { orbits, beatOrbit } = orbitsOf([5, 3, 1])
    expect(orbits).toEqual([[0, 2], [1]])
    expect(beatOrbit).toEqual([0, 1, 0])
  })

  it('gives a single orbit for the cascade', () => {
    expect(orbitsOf([3]).orbits).toEqual([[0]])
  })
})

describe('canonicalRotation', () => {
  it('rotates to the lexicographically largest form', () => {
    expect(canonicalRotation([1, 5, 3])).toEqual([5, 3, 1])
    expect(canonicalRotation([3, 1, 5])).toEqual([5, 3, 1])
    expect(canonicalRotation([5, 3, 1])).toEqual([5, 3, 1])
  })
})

describe('swapSites', () => {
  it('order matters: 42 gives 33 or 51 depending on direction', () => {
    expect(swapSites([4, 2], 0, 1)).toEqual([3, 3])
    expect(swapSites([4, 2], 1, 0)).toEqual([1, 5])
  })

  it('measures cyclic forward distance', () => {
    expect(siteDistance(3, 0, 2)).toBe(2)
    expect(siteDistance(3, 2, 0)).toBe(1)
  })

  it('rejects swaps where the throw cannot reach forward', () => {
    expect(canSwapSites([5, 0, 1], 1, 2)).toBe(false)
    expect(canSwapSites([5, 0, 1], 0, 1)).toBe(true)
  })

  it('rejects swapping a site with itself', () => {
    expect(canSwapSites([5, 3, 1], 1, 1)).toBe(false)
  })

  it('preserves validity and ball count', () => {
    const result = swapSites([5, 3, 1], 0, 1)
    expect(isValidVanilla(result)).toBe(true)
    expect(ballCount(result)).toBe(3)
  })
})

describe('repeatPattern', () => {
  it('repeats the throws k times', () => {
    expect(repeatPattern([3], 3)).toEqual([3, 3, 3])
    expect(repeatPattern([5, 1], 2)).toEqual([5, 1, 5, 1])
  })
})

describe('enumeratePatterns', () => {
  // Independent oracle: brute-force all height sequences and canonicalize.
  const bruteForce = (balls: number, period: number): Set<string> => {
    const found = new Set<string>()
    const total = balls * period
    const seq = new Array<number>(period).fill(0)
    const recurse = (site: number, remaining: number) => {
      if (site === period) {
        if (remaining === 0 && isValidVanilla(seq)) {
          found.add(idOf(canonicalRotation(seq)))
        }
        return
      }
      for (let h = 0; h <= remaining; h++) {
        seq[site] = h
        recurse(site + 1, remaining - h)
      }
    }
    recurse(0, total)
    return found
  }

  it('finds every 3-ball period-3 pattern exactly once', () => {
    const patterns = enumeratePatterns(3, 3)
    const ids = new Set(patterns.map(idOf))
    expect(ids.size).toBe(patterns.length)
    expect(ids).toEqual(bruteForce(3, 3))
    expect(ids.has(idOf([5, 3, 1]))).toBe(true)
    expect(ids.has(idOf([4, 4, 1]))).toBe(true)
    expect(ids.has(idOf([3, 3, 3]))).toBe(true)
  })

  it('finds every 2-ball period-4 pattern exactly once', () => {
    const ids = new Set(enumeratePatterns(2, 4).map(idOf))
    expect(ids).toEqual(bruteForce(2, 4))
  })
})

describe('swapPath', () => {
  it('returns the trivial path for equal patterns', () => {
    expect(swapPath([5, 3, 1], [5, 3, 1])).toEqual([[5, 3, 1]])
  })

  it('connects patterns of the same period and ball count', () => {
    const path = swapPath([3, 3, 3], [5, 3, 1])
    expect(path).not.toBeNull()
    expect(path![0]).toEqual([3, 3, 3])
    expect(path![path!.length - 1]).toEqual([5, 3, 1])
    for (const step of path!) {
      expect(isValidVanilla(step)).toBe(true)
      expect(ballCount(step)).toBe(3)
    }
  })
})

describe('deriveSteps', () => {
  it('derives 531 from the cascade via one repeat and swaps', () => {
    const result = deriveSteps([5, 3, 1], [3])
    expect(result.error).toBeUndefined()
    const steps = result.steps!
    expect(steps[0]).toMatchObject({ type: 'repeat', k: 3 })
    expect(steps[0].after).toEqual([3, 3, 3])
    for (let i = 1; i < steps.length; i++) {
      expect(steps[i].type).toBe('swap')
      expect(steps[i].before).toEqual(steps[i - 1].after)
      expect(isValidVanilla(steps[i].after)).toBe(true)
    }
    expect(steps[steps.length - 1].after).toEqual([5, 3, 1])
  })

  it('needs no repeat step when periods already match', () => {
    const result = deriveSteps([4, 4, 1], [5, 3, 1])
    expect(result.error).toBeUndefined()
    expect(result.steps!.every((s) => s.type === 'swap')).toBe(true)
  })

  it('rejects a different ball count', () => {
    const result = deriveSteps([5, 3, 4], [3])
    expect(result.error).toContain('balls')
  })

  it('rejects a period that is not a multiple of the start period', () => {
    const result = deriveSteps([5, 3, 1], [4, 2])
    expect(result.error).toContain('period')
  })

  it('rejects invalid targets', () => {
    const result = deriveSteps([5, 4, 3], [3])
    expect(result.error).toContain('not a valid siteswap')
  })
})

describe('pattern graph', () => {
  it('stores each undirected edge once regardless of direction', () => {
    let edges = withEdge([], '3,3', '5,1', 'swap')
    edges = withEdge(edges, '5,1', '3,3', 'swap')
    expect(edges).toHaveLength(1)
    expect(edges[0].a < edges[0].b).toBe(true)
  })

  it('drops self-loops', () => {
    expect(withEdge([], '3', '3', 'swap')).toHaveLength(0)
  })

  it('does not duplicate nodes', () => {
    let nodes = withNode({}, [5, 3, 1])
    nodes = withNode(nodes, [5, 3, 1])
    expect(Object.keys(nodes)).toHaveLength(1)
  })
})

describe('fillGraph', () => {
  it('fills every period reached so far and keeps edges undirected', () => {
    const root = [3]
    const repeated = [3, 3]
    const graph: PatternGraph = {
      nodes: {
        [idOf(root)]: makeNode(root),
        [idOf(repeated)]: makeNode(repeated),
      },
      edges: [],
    }
    const { graph: filled, cap, skippedPeriods } = fillGraph(graph, root)
    expect(cap).toBe(2)
    expect(skippedPeriods).toEqual([])
    const ids = new Set(Object.keys(filled.nodes))
    // All 3-ball patterns of period 1 and 2: 3, 33, 42, 51, 60.
    expect(ids).toEqual(
      new Set([idOf([3]), idOf([3, 3]), idOf([4, 2]), idOf([5, 1]), idOf([6, 0])]),
    )
    // Undirected: no unordered pair appears twice.
    const pairs = filled.edges.map((e) => `${e.a}|${e.b}|${e.kind}`)
    expect(new Set(pairs).size).toBe(pairs.length)
    for (const e of filled.edges) {
      expect(e.a < e.b).toBe(true)
    }
    // Every swap edge is reversible: a swap exists in both directions.
    const swapReaches = (fromId: string, toId: string) => {
      const throws = filled.nodes[fromId].throws
      for (let f = 0; f < throws.length; f++) {
        for (let t = 0; t < throws.length; t++) {
          if (!canSwapSites(throws, f, t)) continue
          if (idOf(canonicalRotation(swapSites(throws, f, t))) === toId) return true
        }
      }
      return false
    }
    for (const e of filled.edges.filter((e) => e.kind === 'swap')) {
      expect(swapReaches(e.a, e.b)).toBe(true)
      expect(swapReaches(e.b, e.a)).toBe(true)
    }
  })
})
