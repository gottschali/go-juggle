import type { Preset } from '@gojuggle/animator-core'
import { JL_PRESETS, JML_PRESETS } from './jlPresets'
import { lazyRecord } from './lazyRecord'

const HAND_ROLLED: Record<string, Preset> = {
  cascade: {
    label: 'Standard',
    period: 2,
    fn: (hand) => {
      const s = hand === 0 ? 1 : -1
      // No carryVia: the dwell scoop comes from the velocity-matched handles
      // alone (passist-style single catch->throw cubic), which stays a clean
      // convex scoop. A mid control point forced an S-bump and a near-stop at
      // the bottom -- add one back only when a shaped drag is wanted.
      return {
        thr: [s * 7, 0, 100],
        cat: [s * 33, 0, 100],
        carryVia: [],
        emptyVia: [[s * 22, 0, 108]],
      }
    },
  },
  reverse: {
    label: 'Reverse cascade',
    period: 2,
    fn: (hand) => {
      const s = hand === 0 ? 1 : -1
      return {
        thr: [s * 30, 0, 106],
        cat: [s * 8, 0, 98],
        carryVia: [],
        emptyVia: [[s * 18, 0, 112]],
      }
    },
  },
  halfshower: {
    label: 'Half shower',
    period: 2,
    note: "the right hand throws over the top from outside, the left catches those on its outside a little high; the other half is a cascade. After Juggling Lab's 3-Half Shower B, lowered and made one-sided from the Library of Juggling review",
    auto: { dwell: 1, tempo: 3.572 },
    fn: (hand) =>
      hand === 0
        ? { thr: [37.5, 0, 125], cat: [20, 0, 100], carryVia: [], emptyVia: [] }
        : { thr: [-20, 0, 100], cat: [-35, 0, 110], carryVia: [], emptyVia: [] },
  },
  statue: {
    label: 'Statue',
    period: 2,
    note: 'hand 1 freezes overhead (thr == cat, held well above the head) like a raised static arm; hand 0 juggles the pattern normally underneath it',
    fn: (hand) => {
      if (hand === 1) {
        return {
          thr: [-15, 0, 175],
          cat: [-15, 0, 175],
          carryVia: [[-15, 0, 170]],
          emptyVia: [[-15, 0, 160]],
        }
      }
      // juggling hand: plain cascade, single-cubic scoop (see cascade preset)
      return {
        thr: [7, 0, 100],
        cat: [33, 0, 100],
        carryVia: [],
        emptyVia: [[22, 0, 108]],
      }
    },
  },
  factory: {
    label: 'Factory',
    period: 4,
    note: "left hand drags its '2' across the top and releases into a solved drop; right runs two columns. Auto-configures 42, slow tempo, long dwell.",
    auto: { pattern: '42', dwell: 1.6, tempo: 2.8 },
    fn: (hand, beat) => {
      if (hand === 0) {
        // two columns, alternating x
        const x = (((beat / 2) % 2) + 2) % 2 === 0 ? 12 : 26
        return {
          thr: [x, 0, 103],
          cat: [x, 0, 101],
          carryVia: [[x, 0, 94]],
          emptyVia: [[x + 3, 0, 98]],
        }
      }
      // the carried ball: catch low-left after the drop, sweep low + right, rise above the
      // columns, drag across the top, release top-left; empty hand follows the drop back down
      return {
        cat: [-26, 2, 114],
        carryVia: [
          [-4, 4, 96],
          [30, 4, 130],
          [32, 2, 176],
          [4, 0, 180],
        ],
        thr: [-24, 0, 172],
        emptyVia: [[-30, 2, 140]],
      }
    },
  },
}

const keys = [HAND_ROLLED, JL_PRESETS, JML_PRESETS].flatMap(Object.keys)
const clashes = keys.filter((key, i) => keys.indexOf(key) !== i)
if (clashes.length > 0) throw new Error(`preset keys used twice: ${clashes.join(', ')}`)

// The hand-made presets, then the ones built from Juggling Lab's hands=
// tables, then the ones from its patterns written event by event.
export const PRESETS: Record<string, Preset> = lazyRecord({
  ...Object.fromEntries(Object.entries(HAND_ROLLED).map(([key, preset]) => [key, () => preset])),
  ...JL_PRESETS,
  ...JML_PRESETS,
})
