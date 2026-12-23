import { BODY, type LibraryEntry, type Rule, type Vec3 } from '@gojuggle/animator-core'

// Moves: library entries for chosen throws, where a modifier is for the
// whole trick (doc/adr/0015-choreography-model.md, and the review's
// vocabulary in doc/animator-review-triage.md, group E). A trick applies one
// with a selector: { select: { height: 4, crossing: true }, mods: [{ id:
// 'crossunder' }] } throws every crossing 4 from under the other arm. Each
// is written against what the style before it put down: an offset moves
// that, a place sets it.

/**
 * Named positions, in the mirrored frame (x out from the body's middle for
 * the hand, forward, up; cm): one name is the mirrored point for each hand.
 * A first set, for the moves below; the grid and its names are open.
 */
export const POSITIONS: Record<string, { label: string; v: Vec3 }> = {
  across: { label: 'Across', v: [-22, 0, 100] },
  middle: { label: 'Middle', v: [0, 0, 100] },
  acrosshigh: { label: 'Across, at the shoulder', v: [-20, 0, 135] },
  middlehigh: { label: 'Middle, at the shoulder', v: [0, 4, 140] },
  // behind the back, a hand's width behind the body, low on its own side
  behind: { label: 'Behind the back', v: [8, BODY.planeY - 18, 95] },
  // beside the hip at the waist, in the body's plane: the way round the body to behind the back
  besidehip: { label: 'Beside the hip', v: [BODY.hipWidth / 2 + 8, BODY.planeY, 100] },
  // about where the cascade catches, a little higher: an outside throw leaves from here
  outer: { label: 'Outside, a little high', v: [34, 0, 106] },
}

const at = (anchor: Rule['at'], ...ops: NonNullable<Rule['ops']>): Rule => ({
  select: {},
  at: anchor,
  ops,
})

/** How far above where the style has it a slam starts, or a tap catches (cm): about the shoulder. */
export const RAISED_CM = 38

export const MOVES: Record<string, LibraryEntry> = {
  crossunder: {
    label: 'Crossunder',
    note: 'Thrown from the other side, the arm reaching under the other: a crossing throw becomes a column on that side.',
    rules: [at('throw', { op: 'place', position: 'across' }, { op: 'elbow', elbow: 'under' })],
  },
  middlecolumn: {
    label: 'Column in the middle',
    note: 'Thrown straight up from the middle and caught there again: the lone 4 of the Five Ball Multiplex Columns.',
    rules: [
      at('throw', { op: 'place', position: 'middle' }),
      at('catch', { op: 'place', position: 'middle' }),
    ],
  },
  crossover: {
    label: 'Crossover',
    note: 'Thrown from the other side, the arm reaching over the other.',
    rules: [at('throw', { op: 'place', position: 'across' }, { op: 'elbow', elbow: 'over' })],
  },
  slam: {
    label: 'Slam',
    note: 'Thrown down from above the shoulder, palm to the floor. `raise` is how far above the style the throw is: 0 where the movement already has it high.',
    params: { raise: { kind: 'number', default: RAISED_CM, min: 0, max: 60 } },
    rules: [at('throw', { op: 'offset', v: [0, 0, 1], by: 'raise' }, { op: 'pose', pose: 'claw' })],
  },
  tap: {
    label: 'Tap',
    note: 'Caught at the shoulder and let go at once, palm down: the prop drops.',
    rules: [
      at('catch', { op: 'offset', v: [0, 0, RAISED_CM] }, { op: 'pose', pose: 'claw' }),
      at('throw', { op: 'offset', v: [0, 0, RAISED_CM] }, { op: 'pose', pose: 'claw' }),
    ],
  },
  drag: {
    label: 'Drag',
    note: 'Caught at the shoulder, carried across in one sweep and dropped on the other side, as in the Factory.',
    rules: [
      at('catch', { op: 'offset', v: [0, 0, RAISED_CM] }),
      at('dwell@0.5', { op: 'via', position: 'middlehigh' }),
      at('throw', { op: 'place', position: 'acrosshigh' }, { op: 'pose', pose: 'claw' }),
    ],
  },
  split: {
    label: 'Split multiplex',
    note: 'The props of a multiplex leave side by side and part, not stacked.',
    rules: [{ select: {}, ops: [{ op: 'multiplex', style: 'side' }] }],
  },
  circle: {
    label: 'Circle',
    note: "A loop in the hand's way while it holds the prop, turning outward (out at the top) or inward, as the 2s of Jeanne or Relf's Factory.",
    params: {
      turn: { kind: 'choice', default: 'outward', options: ['outward', 'inward'] },
      radius: { kind: 'number', default: 12, min: 4, max: 30 },
      during: { kind: 'choice', default: 'dwell', options: ['dwell', 'empty'] },
    },
    rules: (['dwell', 'empty'] as const).flatMap((during) =>
      (['outward', 'inward'] as const).map((turn): Rule => ({
        select: {},
        when: { turn, during },
        at: `${during}@0`,
        ops: [{ op: 'circle', radius: 1, turn, by: 'radius' }],
      })),
    ),
  },
  circleround: {
    label: 'Circle round a prop',
    note: "A loop round a prop in the air, the hand going under, past and over it: the prop the other hand threw last (Peter's Shuffle's 2, Relf's Factory), or the one this hand has just thrown (a flourish). `during` is the part of the hand's way the loop takes.",
    params: {
      of: { kind: 'choice', default: 'otherProp', options: ['otherProp', 'prop'] },
      turn: { kind: 'choice', default: 'outward', options: ['outward', 'inward'] },
      radius: { kind: 'number', default: 12, min: 4, max: 30 },
      during: { kind: 'choice', default: 'empty', options: ['empty', 'dwell'] },
    },
    rules: (['dwell', 'empty'] as const).flatMap((during) =>
      (['outward', 'inward'] as const).flatMap((turn) =>
        (['otherProp', 'prop'] as const).map((of): Rule => ({
          select: {},
          when: { turn, during, of },
          at: `${during}@0`,
          ops: [{ op: 'circle', radius: 1, turn, by: 'radius', round: of }],
        })),
      ),
    ),
  },
  handover: {
    label: 'Hand-over',
    note: "Caught beside the other hand, which hands the prop over rather than throwing it: a 1 handed across, or the 2 that switches hands in Kato's Crux.",
    rules: [at('catch', { op: 'place', v: [6, 0, 0], rel: 'otherHand' })],
  },
  peakcatch: {
    label: 'Catch at the peak',
    note: 'Caught from above where the prop stops rising, as the Cherry Picker catches every prop.',
    rules: [at('catch', { op: 'peak' }, { op: 'pose', pose: 'claw' })],
  },
  behindback: {
    label: 'Behind the back',
    note: 'Thrown from behind the back, the arm round the body; caught in front as before.',
    // the hand goes round the hip, not through it, on its way back and out
    // again, passing it at about the time a steady pace would
    rules: [
      at('throw', { op: 'place', position: 'behind' }, { op: 'elbow', elbow: 'under' }),
      at('dwell@0.6', { op: 'via', position: 'besidehip' }),
      at('empty@0.4', { op: 'via', position: 'besidehip' }),
    ],
  },
  millsthrow: {
    label: 'Mills Mess throw',
    note: 'A throw made the Mills Mess way, from the other side over the arm that threw before: a crossover.',
    rules: [{ select: {}, mods: [{ id: 'crossover' }] }],
  },
  switcharms: {
    label: 'Switching arms',
    note: 'With the arms crossed, the arm that throws next is on top and the one that catches below, switching at each throw: the Frantic Cascade.',
    rules: [{ select: {}, ops: [{ op: 'elbow', elbow: 'throwing' }] }],
  },
  armswap: {
    label: 'Other arm on top',
    note: 'With the arms crossed, the other arm goes on top at this throw and stays there until the next switch. Switching arms does it at every throw.',
    rules: [{ select: {}, ops: [{ op: 'elbow', elbow: 'switch' }] }],
  },
  wimpy: {
    label: 'Wimpy cross',
    note: 'Two props crossing at once pass one a little above the other, not one in front: a wimpy cross, as in the Rainbow Arches.',
    rules: [{ select: {}, ops: [{ op: 'part', axis: 'height' }] }],
  },
  // `outside` is the id stored tricks use for the reverse throw
  outside: {
    label: 'Reverse throw',
    note: 'Caught where the style throws and thrown where it catches: the event turned round, as in a reverse cascade.',
    rules: [{ select: {}, ops: [{ op: 'transform', kind: 'reverse' }] }],
  },
  overthetop: {
    label: 'Outside throw',
    note: "Thrown from the outside, over the top, from about where the hand caught it; the catch stays as it was: the tennis ball of Juggler's Tennis.",
    rules: [at('throw', { op: 'place', position: 'outer' })],
  },
}
