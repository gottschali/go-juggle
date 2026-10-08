import { jifSchema, type JifInput } from './schema'

/**
 * Serializes a JIF document to JSON (2-space indent). It goes through
 * jifSchema first, so the output is normalized, in the schema's key order,
 * and valid: parseJif(serializeJif(jif)) equals jif for a parsed document.
 */
export function serializeJif(jif: JifInput): string {
  return JSON.stringify(jifSchema.parse(jif), null, 2) + '\n'
}
