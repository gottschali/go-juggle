// Juggling Lab `hands=` MHN hand-layout grammar (MhnHands.kt in the JL
// repo). Parsing is a faithful TS port of the extractor that produced
// data/animator/presets/jl-hands.json (data/animator/presets/
// extract-jl-hands.mjs) -- the extractor stays the offline tool, this is the
// library-side implementation the M4 generators will use, cross-validated
// against the extractor's stored output by jlHands.test.ts.
//
// Coordinate frame: parsed coords are [x, y, z] cm in the JML event frame
// (x lateral, y front/back, z up); the textual input order inside `(...)`
// is (x, z, y). `null` coords mean "interpolate". Per-beat semantics
// (index 0 = throw, catchIndex = catch, default last) are documented in
// jl-hands.json's _meta and docs/PRIOR_ART.md.

export type JlCoord = [number, number, number] | null

export interface JlHandsBeat {
  coords: JlCoord[]
  catchIndex: number
}

export interface JlHandsJuggler {
  beats: JlHandsBeat[]
}

// (...)^n repeat expansion, per jlExpandRepeats in JlFunc.kt
function expandRepeats(str: string): string {
  let out = ''
  let pos = 0
  while (pos < str.length) {
    const ch = str[pos]
    if (ch !== '(') {
      out += ch
      pos++
      continue
    }
    let depth = 1
    let end = pos + 1
    while (end < str.length && depth > 0) {
      if (str[end] === '(') depth++
      if (str[end] === ')') depth--
      end++
    }
    const closeIdx = end - 1
    const m = /^\^(\d+)/.exec(str.slice(end))
    if (depth !== 0 || !m) {
      out += ch
      pos++
      continue
    }
    const inner = expandRepeats(str.slice(pos + 1, closeIdx))
    out += inner.repeat(parseInt(m[1], 10))
    pos = end + m[0].length
  }
  return out
}

function splitOutsideParens(str: string, sep: string): string[] {
  const parts: string[] = []
  let depth = 0
  let cur = ''
  for (const ch of str) {
    if (ch === '(') depth++
    if (ch === ')') depth--
    if (ch === sep && depth === 0) {
      parts.push(cur)
      cur = ''
    } else {
      cur += ch
    }
  }
  if (cur.trim() !== '') parts.push(cur)
  return parts
}

function parseBeat(beatStr: string): JlHandsBeat {
  const coords: JlCoord[] = []
  let catchIndex = -1
  let pos = 0
  while (pos < beatStr.length) {
    const ch = beatStr[pos]
    if (ch === ' ') {
      pos++
    } else if (ch === '-') {
      coords.push(null)
      pos++
    } else if (ch === 'T' || ch === 't') {
      if (coords.length > 0) throw new Error(`T not at start: ${beatStr}`)
      pos++
    } else if (ch === 'C' || ch === 'c') {
      if (coords.length === 0) throw new Error(`C at start: ${beatStr}`)
      if (catchIndex !== -1) throw new Error(`two catches: ${beatStr}`)
      catchIndex = coords.length
      pos++
    } else if (ch === '(') {
      const close = beatStr.indexOf(')', pos + 1)
      if (close < 0) throw new Error(`unclosed paren: ${beatStr}`)
      const parts = beatStr
        .slice(pos + 1, close)
        .split(',')
        .map((p) => parseFloat(p.trim()))
      if (parts.some(Number.isNaN)) throw new Error(`bad coord: ${beatStr}`)
      coords.push([parts[0] ?? 0, parts[2] ?? 0, parts[1] ?? 0])
      pos = close + 1
    } else {
      throw new Error(`bad character '${ch}' in: ${beatStr}`)
    }
  }
  if (coords.length < 2) throw new Error(`fewer than 2 coords: ${beatStr}`)
  if (coords[0] === null) throw new Error(`no throw coord: ${beatStr}`)
  const finalCatchIndex = catchIndex !== -1 ? catchIndex : coords.length - 1
  if (coords[finalCatchIndex] === null) throw new Error(`no catch coord: ${beatStr}`)
  return { coords, catchIndex: finalCatchIndex }
}

/** Parses one `hands=` value (may cover several jugglers, split on `|`/`!`). */
export function parseJlHands(config: string): JlHandsJuggler[] {
  const clean = expandRepeats(config).replace(/[<>{}]/g, '')
  const jugglerStrings = clean.split(/[|!]/)
  return jugglerStrings.map((jugglerStr) => ({
    beats: splitOutsideParens(jugglerStr.trim(), '.').map(parseBeat),
  }))
}

const fmtCoord = (c: [number, number, number]): string => {
  // textual order is (x, z, y); omit trailing zero components like JL does
  const [x, y, z] = c
  if (y !== 0) return `(${x},${z},${y})`
  if (z !== 0) return `(${x},${z})`
  return `(${x})`
}

/**
 * Serializes to canonical `hands=` form: repeats expanded, no whitespace,
 * `C` only where the catch is not the last coord, each beat terminated by
 * `.`, jugglers joined with `|`. Not byte-identical to arbitrary input
 * (which may use `^n` repeats or spacing) -- the round-trip contract is
 * parseJlHands(serializeJlHands(x)) deep-equals x.
 */
export function serializeJlHands(jugglers: JlHandsJuggler[]): string {
  return jugglers
    .map(({ beats }) =>
      beats
        .map(({ coords, catchIndex }) => {
          let out = ''
          coords.forEach((c, i) => {
            if (i === catchIndex && catchIndex !== coords.length - 1) out += 'C'
            out += c === null ? '-' : fmtCoord(c)
          })
          return out + '.'
        })
        .join(''),
    )
    .join('|')
}
