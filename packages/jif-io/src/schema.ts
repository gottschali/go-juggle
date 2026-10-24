import { z } from 'zod'

// Interpret schemas rather than compile them with new Function: the app's
// Content-Security-Policy forbids eval, and zod would otherwise probe for
// it on first use, which the browser reports as a violation.
z.config({ jitless: true })

// JIF, the Juggling Interchange Format passist (github.com/helbling/passist)
// reads and writes: a pattern as jugglers, their limbs, the props, and the
// throws between limbs over time. This schema is the format's single
// definition here: parseJif validates and normalizes with it, the Jif types
// are inferred from it, and jif.schema.json (the published JSON Schema,
// served at /jif/schema.json) is generated from it: schema.test.ts fails
// when the file is stale, and `pnpm run test:update` rewrites it.
//
// What JSON Schema can't say (a throw's limbs and prop must exist, a
// permutation must be one) is checked in jifSchema's refinement, so parseJif
// still rejects it.

/**
 * A point in meters, [x, y, z] with y up. The two-element shorthand [x, z]
 * stands for a point on the floor (y = 0) and parses to three elements.
 */
const point = z
  .array(z.number())
  .min(2)
  .max(3)
  .transform((p): [number, number, number] =>
    p.length === 2 ? [p[0], 0, p[1]] : [p[0], p[1], p[2]],
  )

const index = z.number().int().nonnegative()

export const jifJugglerSchema = z
  .object({
    name: z.string().optional(),
    position: point.meta({
      description:
        'Where the juggler stands: [x, y, z] in meters with y up, or [x, z] on the floor.',
    }),
    lookAt: point.meta({
      description:
        'The point the juggler faces: [x, y, z] in meters with y up, or [x, z] on the floor.',
    }),
  })
  .meta({ description: 'A juggler, placed in the scene.' })

export const jifLimbSchema = z
  .object({
    juggler: index.meta({ description: 'Index into jugglers.' }),
    type: z.string().meta({
      description: 'Which limb: "right hand", "left hand", ...',
      examples: ['right hand'],
    }),
  })
  .meta({ description: 'A limb that throws and catches: one hand of a juggler.' })

export const jifPropSchema = z
  .object({
    color: z.string().meta({ description: 'A CSS color.', examples: ['#c0392b'] }),
    type: z
      .string()
      .meta({ description: 'The kind of prop: "ball", "club", "ring", ...', examples: ['ball'] }),
  })
  .meta({ description: 'A prop.' })

export const jifThrowSchema = z
  .object({
    time: z.number().meta({ description: 'The beat the throw leaves the hand on.' }),
    duration: z.number().positive().meta({
      description: 'Beats until the next throw from the catching limb: the siteswap height.',
    }),
    from: index.meta({ description: 'Index into limbs: the throwing limb.' }),
    to: index.meta({ description: 'Index into limbs: the catching limb.' }),
    label: z
      .string()
      .optional()
      .meta({ description: 'The throw in siteswap notation, e.g. "6x".' }),
    prop: index.optional().meta({ description: 'Index into props: the prop thrown.' }),
  })
  .meta({ description: 'One throw, from one limb to another.' })

export const jifRepetitionSchema = z
  .object({
    period: z.number().positive().meta({ description: 'Beats until the throws repeat.' }),
    limbPermutation: z.array(index).optional().meta({
      description:
        'Which limb takes over the throws of each limb on the next repetition (identity when absent).',
    }),
    propPermutation: z.array(index).optional().meta({
      description:
        'Which prop takes over the throws of each prop on the next repetition (identity when absent).',
    }),
  })
  .meta({ description: 'How the throws repeat.' })

const jifObject = z.object({
  meta: z
    .object({ name: z.string().optional() })
    .optional()
    .meta({ description: 'About the document: the name of the pattern.' }),
  highLevelDescription: z
    .object({ type: z.string(), description: z.string() })
    .optional()
    .meta({
      description: 'The pattern in a notation the throws were generated from.',
      examples: [{ type: 'vanillaSiteswap', description: '531' }],
    }),
  jugglers: z.array(jifJugglerSchema),
  limbs: z.array(jifLimbSchema),
  props: z.array(jifPropSchema),
  timeStretchFactor: z
    .number()
    .positive()
    .default(1)
    .meta({ description: 'Scales the time axis: 2 plays the throws at half speed.' }),
  valid: z
    .boolean()
    .optional()
    .meta({ description: 'Whether the generator considered the pattern valid.' }),
  repetition: jifRepetitionSchema.optional(),
  period: z
    .number()
    .positive()
    .optional()
    .meta({ description: 'Deprecated: repetition.period.', deprecated: true }),
  throws: z.array(jifThrowSchema).meta({ description: 'The throws of one repetition.' }),
})

const isPermutation = (p: number[], length: number) =>
  p.length === length && new Set(p).size === length && p.every((x) => x < length)

/** A JIF document. Parsing normalizes it: three-element points, the period in repetition, throws by time. */
export const jifSchema = jifObject
  .superRefine((jif, ctx) => {
    jif.throws.forEach((t, i) => {
      for (const key of ['from', 'to'] as const) {
        if (t[key] >= jif.limbs.length) {
          ctx.addIssue({ code: 'custom', path: ['throws', i, key], message: `no limb ${t[key]}` })
        }
      }
      if (t.prop !== undefined && t.prop >= jif.props.length) {
        ctx.addIssue({ code: 'custom', path: ['throws', i, 'prop'], message: `no prop ${t.prop}` })
      }
    })
    jif.limbs.forEach((l, i) => {
      if (l.juggler >= jif.jugglers.length) {
        ctx.addIssue({
          code: 'custom',
          path: ['limbs', i, 'juggler'],
          message: `no juggler ${l.juggler}`,
        })
      }
    })
    const rep = jif.repetition
    if (rep?.limbPermutation && !isPermutation(rep.limbPermutation, jif.limbs.length)) {
      ctx.addIssue({
        code: 'custom',
        path: ['repetition', 'limbPermutation'],
        message: `not a permutation of the ${jif.limbs.length} limbs`,
      })
    }
    if (rep?.propPermutation && !isPermutation(rep.propPermutation, jif.props.length)) {
      ctx.addIssue({
        code: 'custom',
        path: ['repetition', 'propPermutation'],
        message: `not a permutation of the ${jif.props.length} props`,
      })
    }
  })
  .transform(({ period, ...jif }) => ({
    ...jif,
    repetition: jif.repetition ?? (period !== undefined ? { period } : undefined),
    throws: jif.throws.toSorted((a, b) => a.time - b.time),
  }))

/** A parsed, normalized JIF document. */
export type Jif = z.output<typeof jifSchema>
/** A JIF document as written, before normalization. */
export type JifInput = z.input<typeof jifSchema>
export type JifJuggler = Jif['jugglers'][number]
export type JifLimb = Jif['limbs'][number]
export type JifProp = Jif['props'][number]
export type JifThrow = Jif['throws'][number]
export type JifRepetition = NonNullable<Jif['repetition']>

/** jifSchema as a JSON Schema (draft 2020-12): what jif.schema.json holds. */
export function jifJsonSchema(): Record<string, unknown> {
  const { $schema, ...schema } = z.toJSONSchema(jifObject, { io: 'input', target: 'draft-2020-12' })
  return {
    $schema,
    $id: 'https://juggle.ch/jif/schema.json',
    title: 'JIF',
    description:
      'The Juggling Interchange Format: a juggling pattern as jugglers, their limbs, the props, and the throws between limbs over time.',
    ...schema,
  }
}
