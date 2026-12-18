/** One pattern read from pasted text: a siteswap and, if the line gives one, a name. */
export interface PastedPattern {
  /** The line it came from, counting from 1, so a problem can be traced back. */
  line: number
  notation: string
  /** The rest of the line after the notation; '' for none. */
  name: string
}

const opening = '([{<'
const closing = ')]}>'

/**
 * Where a line's notation ends: at the first space outside brackets that
 * doesn't sit next to a comma. The siteswap grammar allows spaces inside
 * brackets ("(4, 2x)(2x, 4)", "<3p | 3>") and around the commas of a list
 * of long throws ("11, 1, 3"), so those don't end it; spaces between
 * plain throws ("5 3 1") do, which makes the rest the name.
 */
function notationEnd(line: string): number {
  let depth = 0
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (opening.includes(c)) depth++
    else if (closing.includes(c)) depth = Math.max(0, depth - 1)
    else if (/\s/.test(c) && depth === 0) {
      const before = line.slice(0, i).trimEnd().at(-1)
      const after = line.slice(i).trimStart()
      const continues = after.startsWith(',') || (before === ',' && /^[0-9a-o[]/.test(after))
      if (!continues) return i
    }
  }
  return line.length
}

// A throw of Prechac notation, as the parser reads it: a value (3, 4.5,
// 16/3, 5¹⁄₃, a letter) and p or P for a pass, with how many jugglers on
// (3p2, 3p₂). A letter is one, so a name after the throws stays a name.
const prechacThrow =
  /^(?:[0-9]+(?:[./][0-9]+)?|[0-9]*[⁰¹²³⁴⁵⁶⁷⁸⁹]+⁄[₀-₉]+|[a-o])(?:[pP][0-9₀-₉]*)?$/

/**
 * Where a line in Prechac notation ends: 4.5p 3 3 writes its throws apart,
 * after the number of jugglers when that isn't two (3: 4.5p 3 3). The
 * leading run of throws is the notation when one of them is a fraction or a
 * pass, so 5 3 1 is still the pattern 5 named "3 1". Undefined for a line
 * that isn't Prechac.
 */
function prechacEnd(line: string): number | undefined {
  const start = /^\d+:\s*/.exec(line)?.[0].length ?? 0
  let end = start
  let prechac = false
  for (const match of line.slice(start).matchAll(/\S+/g)) {
    if (!prechacThrow.test(match[0])) break
    prechac ||= /[./⁄pP]/.test(match[0])
    end = start + match.index + match[0].length
  }
  return prechac ? end : undefined
}

/**
 * Reads pasted lines of `<notation> [name]`: the notation first (see
 * notationEnd for the spaces it may hold), then the rest of the line,
 * trimmed, as the trick's name. Blank lines and lines starting with `#`
 * are skipped.
 */
export function parsePastedPatterns(text: string): PastedPattern[] {
  const patterns: PastedPattern[] = []
  text.split(/\r\n|\r|\n/).forEach((raw, i) => {
    const line = raw.trim()
    if (line === '' || line.startsWith('#')) return
    const end = prechacEnd(line) ?? notationEnd(line)
    patterns.push({ line: i + 1, notation: line.slice(0, end), name: line.slice(end).trim() })
  })
  return patterns
}
