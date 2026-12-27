import { describe, expect, it } from 'vitest'
import type { Trick, TrickPattern } from '../api/types'
import type { PropKind } from './props'
import { PATTERN_FIELDS } from './patternFilter'
import {
  constraintsToFilter,
  describeFilter,
  filterToConstraints,
  type PartialConstraints,
} from './trickConstraints'
import { emptyTrickFilter, filterTricks, type TrickRow } from './trickFilter'

// The cases the server's matcher runs too (internal/service), read as text:
// the app's tsconfig has no Node types, so node:fs comes in through a
// computed specifier, as in colors.test.ts.
interface SharedCases {
  fields: string[]
  tricks: Record<
    string,
    {
      props: number | null
      prop?: PropKind
      difficulty: number | null
      tagIds: string[]
      pattern: TrickPattern | null
    }
  >
  cases: { name: string; constraints: PartialConstraints; keep: string[] }[]
}
const fsSpecifier = 'node:fs/promises'
const { readFile } = (await import(/* @vite-ignore */ fsSpecifier)) as {
  readFile: (path: URL, encoding: 'utf8') => Promise<string>
}
const shared: SharedCases = JSON.parse(
  await readFile(
    new URL('../../../../internal/service/testdata/trick_constraints_cases.json', import.meta.url),
    'utf8',
  ),
)

const rows: TrickRow[] = Object.entries(shared.tricks).map(([name, t]) => ({
  trick: {
    id: name,
    name,
    siteswap: t.pattern ? name : null,
    description: null,
    difficulty: t.difficulty,
    numProps: null,
    props: t.props,
    prop: t.prop ?? null,
    owned: true,
    createdAt: '',
    updatedAt: '',
    ...(t.pattern ? { pattern: t.pattern } : {}),
  } satisfies Trick,
}))
const tags = new Map(Object.entries(shared.tricks).map(([name, t]) => [name, t.tagIds]))

describe('training constraints, the cases the server runs too', () => {
  it.each(shared.cases)('$name', ({ constraints, keep }) => {
    const kept = filterTricks(rows, constraintsToFilter(constraints), tags).map((r) => r.trick.id)
    expect(kept.sort()).toEqual([...keep].sort())
  })

  it('knows the same pattern fields as the server', () => {
    expect(PATTERN_FIELDS.map((f) => f.key).sort()).toEqual([...shared.fields].sort())
  })
})

describe('constraintsToFilter and filterToConstraints', () => {
  it('round-trip, and store a filter that keeps nothing out as none', () => {
    expect(filterToConstraints(emptyTrickFilter)).toBeUndefined()
    expect(filterToConstraints({ ...emptyTrickFilter, search: 'cascade' })).toBeUndefined()
    for (const { constraints } of shared.cases) {
      const filter = constraintsToFilter(constraints)
      const stored = filterToConstraints(filter)
      expect(constraintsToFilter(stored)).toEqual(filter)
    }
  })

  it('drops what it cannot read rather than misreading it', () => {
    const f = constraintsToFilter({
      pattern: {
        modes: { period: 'only', bogus: 'only', prime: 'maybe', sync: 'only' },
        heights: { x: 'must', '4': 'sometimes', '5': 'exclude' },
        custom: [{ field: 'nope', op: '=', value: 1 }],
      },
    })
    expect(f.pattern.modes).toEqual({ sync: 'only' })
    expect(f.pattern.heights).toEqual({ 5: 'exclude' })
    expect(f.pattern.custom).toEqual([])
  })
})

describe('describeFilter', () => {
  it('summarizes prop counts and required and excluded throws', () => {
    const f = constraintsToFilter({
      props: [3, 4, 5],
      pattern: { heights: { '4': 'must', '11': 'exclude' } },
    })
    expect(describeFilter(f, () => undefined)).toEqual(['3, 4 or 5 props', 'uses 4', 'no b'])
  })
  it('names the prop kinds, dropping unknown ones', () => {
    const f = constraintsToFilter({
      propKinds: ['clubs', 'rings', 'knives' as PropKind],
    })
    expect(describeFilter(f, () => undefined)).toEqual(['with clubs or rings'])
    expect(filterToConstraints(f)?.propKinds).toEqual(['clubs', 'rings'])
  })
  it('names tags, periods, kinds, multiplex and conditions', () => {
    const f = constraintsToFilter({
      tagIds: ['t1', 'gone'],
      difficulty: [2, 5],
      pattern: {
        heightRange: [0, 5],
        modes: { sync: 'only', multiplex: 'exclude' },
        period: { mode: 'range', range: [3, 12], values: [], parity: 'odd' },
        multiplex: { op: '<=', value: 1 },
        custom: [
          { field: 'scramblable', op: '=', value: 0 },
          { field: 'orbits', op: '>=', value: 2 },
        ],
      },
    })
    expect(describeFilter(f, (id) => (id === 't1' ? 'warmup' : undefined))).toEqual([
      'tagged warmup',
      'difficulty 2-5',
      'odd period 3-12+',
      'throws up to 5',
      'sync only',
      'no multiplex',
      'multiplex ≤ 1',
      'not scramblable',
      'orbits ≥ 2',
    ])
  })
})
