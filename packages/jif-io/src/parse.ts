import type { Jif, JifJuggler, JifLimb, JifProp, JifRepetition, JifThrow } from './types'

// Lenient JIF parsing with passist's advisory contract (Jif.complete in
// their src/lib/jif.mjs returns {jif, warnings} and never throws on content
// problems -- the same warnings model M2 froze for buildSim). Only
// syntactically hopeless input throws; content issues degrade with a
// warning. Leniency exists because upstream "reference" JIF is not strict
// JSON: passist's own 6x4.jif ships trailing commas (docs/PRIOR_ART.md).
export interface ParseJifResult {
  jif: Jif
  warnings: string[]
}

/**
 * Removes trailing commas (`,` directly before `]` or `}`) outside string
 * literals -- the one non-strict-JSON construct real passist fixtures use.
 */
export function stripTrailingCommas(text: string): string {
  let out = ''
  let inString = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inString) {
      out += ch
      if (ch === '\\') {
        out += text[++i] ?? ''
      } else if (ch === '"') {
        inString = false
      }
      continue
    }
    if (ch === '"') {
      inString = true
      out += ch
      continue
    }
    if (ch === ',') {
      let j = i + 1
      while (j < text.length && /\s/.test(text[j])) j++
      if (text[j] === ']' || text[j] === '}') continue
    }
    out += ch
  }
  return out
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const isNumberArray = (v: unknown): v is number[] =>
  Array.isArray(v) && v.every((x) => typeof x === 'number' && Number.isFinite(x))

function isPermutation(v: unknown, length: number): v is number[] {
  if (!isNumberArray(v) || v.length !== length) return false
  const seen = new Set(v)
  return seen.size === length && v.every((x) => Number.isInteger(x) && x >= 0 && x < length)
}

/** Parses (leniently) and normalizes one JIF document. Throws only on unparseable JSON. */
export function parseJif(text: string): ParseJifResult {
  const warnings: string[] = []
  const raw: unknown = JSON.parse(stripTrailingCommas(text))
  if (!isRecord(raw)) throw new SyntaxError('JIF root is not an object')

  const jugglers: JifJuggler[] = []
  if (Array.isArray(raw.jugglers)) {
    for (const j of raw.jugglers) {
      if (!isRecord(j)) {
        warnings.push('dropped a non-object juggler entry')
        continue
      }
      let position = isNumberArray(j.position) ? [...j.position] : null
      let lookAt = isNumberArray(j.lookAt) ? [...j.lookAt] : null
      // passist treats 2-element positions as [x, z] at height 0
      if (position && position.length === 2) position = [position[0], 0, position[1]]
      if (lookAt && lookAt.length === 2) lookAt = [lookAt[0], 0, lookAt[1]]
      if (!position || !lookAt || position.length !== 3 || lookAt.length !== 3) {
        warnings.push('juggler with malformed position/lookAt reset to origin')
        position = position?.length === 3 ? position : [0, 0, 0]
        lookAt = lookAt?.length === 3 ? lookAt : [0, 0, 1]
      }
      const juggler: JifJuggler = { position, lookAt }
      if (typeof j.name === 'string') juggler.name = j.name
      jugglers.push(juggler)
    }
  } else if (raw.jugglers !== undefined) {
    warnings.push('jugglers is not an array; ignored')
  }

  const limbs: JifLimb[] = []
  if (Array.isArray(raw.limbs)) {
    for (const l of raw.limbs) {
      if (isRecord(l) && typeof l.juggler === 'number' && typeof l.type === 'string') {
        limbs.push({ juggler: l.juggler, type: l.type })
      } else {
        warnings.push('dropped a malformed limb entry')
      }
    }
  } else if (raw.limbs !== undefined) {
    warnings.push('limbs is not an array; ignored')
  }

  const props: JifProp[] = []
  if (Array.isArray(raw.props)) {
    for (const p of raw.props) {
      if (isRecord(p) && typeof p.color === 'string' && typeof p.type === 'string') {
        props.push({ color: p.color, type: p.type })
      } else {
        warnings.push('dropped a malformed prop entry')
      }
    }
  } else if (raw.props !== undefined) {
    warnings.push('props is not an array; ignored')
  }

  const throws: JifThrow[] = []
  if (Array.isArray(raw.throws)) {
    for (const t of raw.throws) {
      if (
        !isRecord(t) ||
        typeof t.time !== 'number' ||
        typeof t.duration !== 'number' ||
        typeof t.from !== 'number' ||
        typeof t.to !== 'number' ||
        t.from < 0 ||
        t.from >= limbs.length ||
        t.to < 0 ||
        t.to >= limbs.length
      ) {
        warnings.push('dropped a malformed throw entry')
        continue
      }
      const th: JifThrow = { time: t.time, duration: t.duration, from: t.from, to: t.to }
      if (typeof t.label === 'string') th.label = t.label
      if (typeof t.prop === 'number' && t.prop >= 0 && t.prop < props.length) th.prop = t.prop
      else if (t.prop !== undefined) warnings.push(`dropped out-of-range prop ref ${String(t.prop)}`)
      throws.push(th)
    }
    // passist sorts throws by time after filtering
    throws.sort((a, b) => a.time - b.time)
  } else if (raw.throws !== undefined) {
    warnings.push('throws is not an array; ignored')
  }

  // 6x4.jif spells the loop period as a top-level `period` rather than
  // inside `repetition`; accept both, prefer the explicit repetition.
  let repetition: JifRepetition | undefined
  const rawRep = raw.repetition
  if (isRecord(rawRep) && typeof rawRep.period === 'number') {
    repetition = { period: rawRep.period }
    for (const key of ['limbPermutation', 'propPermutation'] as const) {
      const perm = rawRep[key]
      if (perm === undefined) continue
      const length = key === 'limbPermutation' ? limbs.length : props.length
      if (isPermutation(perm, length)) repetition[key] = [...perm]
      // passist degrades malformed permutations to identity with a warning
      else warnings.push(`${key} is not a permutation of ${length} elements; using identity`)
    }
  } else if (rawRep !== undefined) {
    warnings.push('repetition is malformed; ignored')
  }
  if (!repetition && typeof raw.period === 'number') {
    repetition = { period: raw.period }
  }

  const jif: Jif = { jugglers, limbs, props, throws }
  if (isRecord(raw.meta)) {
    jif.meta = typeof raw.meta.name === 'string' ? { name: raw.meta.name } : {}
  }
  const hld = raw.highLevelDescription
  if (isRecord(hld) && typeof hld.type === 'string' && typeof hld.description === 'string') {
    jif.highLevelDescription = { type: hld.type, description: hld.description }
  }
  jif.timeStretchFactor = typeof raw.timeStretchFactor === 'number' ? raw.timeStretchFactor : 1
  if (typeof raw.valid === 'boolean') jif.valid = raw.valid
  if (repetition) jif.repetition = repetition
  return { jif, warnings }
}
