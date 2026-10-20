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

/** Parses, validates and normalizes a JIF document (see jifSchema). Throws a JifError if it isn't one. */
export function parseJif(text: string): Jif {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (err) {
    throw new JifError(`not JSON: ${(err as Error).message}`)
  }
  const result = jifSchema.safeParse(raw)
  if (!result.success)
    throw new JifError(`not a JIF document:\n${z.prettifyError(result.error)}`, result.error.issues)
  return result.data
}
