import type { Jif } from './types'

/**
 * Serializes a Jif to strict JSON (2-space indent) with a fixed key order,
 * so output is deterministic and diffs stay small. parseJif(serializeJif(x))
 * is the round-trip identity on normalized documents -- serialization never
 * re-introduces the lenient constructs parseJif accepts (trailing commas,
 * top-level period, 2-element positions).
 */
export function serializeJif(jif: Jif): string {
  const doc: Record<string, unknown> = {}
  if (jif.meta) doc.meta = jif.meta
  if (jif.highLevelDescription) doc.highLevelDescription = jif.highLevelDescription
  doc.jugglers = jif.jugglers
  doc.limbs = jif.limbs
  doc.props = jif.props
  if (jif.timeStretchFactor !== undefined) doc.timeStretchFactor = jif.timeStretchFactor
  if (jif.valid !== undefined) doc.valid = jif.valid
  if (jif.repetition) doc.repetition = jif.repetition
  doc.throws = jif.throws
  return JSON.stringify(doc, null, 2) + '\n'
}
