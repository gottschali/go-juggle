import { describe, expect, it } from 'vitest'
import { parseJlHands, serializeJlHands, type JlHandsJuggler } from '@gojuggle/jif-io'
import { jlHandsRaw } from './jlHands'

// Every table in jl-hands.json, two ways:
// 1. parseJlHands agrees with the extractor's stored output (the extractor,
//    data/extract-jl-hands.mjs, runs the same algorithm, so this pins the
//    library's parser against drift).
// 2. serialize -> parse is the identity on the parsed representation (not
//    byte identity with the input, which may use `^n` repeats and spacing
//    the canonical form drops).
const patterns = jlHandsRaw.patterns as { title: string; hands: string; jugglers: JlHandsJuggler[] }[]

describe(`hands= grammar over jl-hands.json (${patterns.length} tables)`, () => {
  it.each(patterns.map((p) => [p.title, p] as const))('%s', (_title, p) => {
    const parsed = parseJlHands(p.hands)
    expect(parsed).toEqual(p.jugglers)
    expect(parseJlHands(serializeJlHands(parsed))).toEqual(parsed)
  })
})
