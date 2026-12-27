import { z } from 'zod'
import { jifSchema, type Jif } from './schema'

/** A document that isn't JIF: not JSON, or JSON that doesn't match jifSchema. */
export class JifError extends Error {
  readonly issues: z.core.$ZodIssue[]
  constructor(message: string, issues: z.core.$ZodIssue[] = []) {
    super(message)
    this.name = 'JifError'
    this.issues = issues
  }
}

// What tells a trailing comma from one in a string: an escape, a quote, and a
// comma with nothing but a closing bracket after it. One token at a time, not
// a whole string, so that a long or unclosed one is still read only once.
const ESCAPE_QUOTE_OR_TRAILING_COMMA = /\\[\s\S]|"|,(?=\s*[}\]])/g

/** JSON.parse, but trailing commas are fine: passist's own examples have them. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch (err) {
    let inString = false
    const strict = text.replace(ESCAPE_QUOTE_OR_TRAILING_COMMA, (token) => {
      if (token === '"') inString = !inString
      return token === ',' && !inString ? '' : token
    })
    if (strict === text) throw err
    return JSON.parse(strict)
  }
}

/** Parses, validates and normalizes a JIF document (see jifSchema). Throws a JifError if it isn't one. */
export function parseJif(text: string): Jif {
  let raw: unknown
  try {
    raw = parseJson(text)
  } catch (err) {
    throw new JifError(`not JSON: ${(err as Error).message}`)
  }
  const result = jifSchema.safeParse(raw)
  if (!result.success)
    throw new JifError(`not a JIF document:\n${z.prettifyError(result.error)}`, result.error.issues)
  return result.data
}
