import type { Preset } from '@gojuggle/animator-core'
import { JL_PRESETS } from './jlPresets'

const HAND_ROLLED: Record<string, Preset> = {
  cascade: {
    label: 'Cascade (auto)',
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
  statue: {
    label: 'Statue',
    period: 2,
    note:
      'hand 1 freezes overhead (thr == cat, held well above the head) like a raised static arm; hand 0 juggles the pattern normally underneath it',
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
    label: 'Factory (42 carry variant)',
    period: 4,
    note:
      "left hand drags its '2' across the top and releases into a solved drop; right runs two columns. Auto-configures 42, slow tempo, long dwell.",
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

const clashes = Object.keys(JL_PRESETS).filter((key) => key in HAND_ROLLED)
if (clashes.length > 0) throw new Error(`preset keys used twice: ${clashes.join(', ')}`)

// The hand-made presets, then the ones built from Juggling Lab's tables.
export const PRESETS: Record<string, Preset> = { ...HAND_ROLLED, ...JL_PRESETS }
