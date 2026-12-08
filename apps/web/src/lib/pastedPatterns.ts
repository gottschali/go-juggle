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
    const end = notationEnd(line)
    patterns.push({ line: i + 1, notation: line.slice(0, end), name: line.slice(end).trim() })
  })
  return patterns
}
