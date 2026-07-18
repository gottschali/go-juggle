import type { ChoreoEvent, Preset, Vec3 } from '@gojuggle/animator-core'

// approximate Mills mess keyframes, right hand; untuned
const MM_TABLE: ChoreoEvent[] = [
  { thr: [-24, 0, 108], cat: [26, 4, 100], carryVia: [[4, 2, 88]], emptyVia: [[-30, 2, 112]] },
  { thr: [2, 0, 106], cat: [-16, 4, 102], carryVia: [[-10, 2, 92]], emptyVia: [[22, 2, 112]] },
  { thr: [22, 0, 104], cat: [-28, 4, 104], carryVia: [[-6, 2, 90]], emptyVia: [[10, 2, 114]] },
]
const mirror = (e: ChoreoEvent): ChoreoEvent => ({
  thr: [-e.thr[0], e.thr[1], e.thr[2]],
  cat: [-e.cat[0], e.cat[1], e.cat[2]],
  carryVia: e.carryVia.map((p): Vec3 => [-p[0], p[1], p[2]]),
  emptyVia: e.emptyVia.map((p): Vec3 => [-p[0], p[1], p[2]]),
})

export const PRESETS: Record<string, Preset> = {
  cascade: {
    label: 'Cascade (auto)',
    period: 2,
    fn: (hand) => {
      const s = hand === 0 ? 1 : -1
      return {
        thr: [s * 7, 0, 100],
        cat: [s * 33, 0, 100],
        carryVia: [[s * 22, 0, 90]],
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
        carryVia: [[s * 20, 0, 90]],
        emptyVia: [[s * 18, 0, 112]],
      }
    },
  },
  statue: {
    label: 'Statue (frozen hands)',
    period: 2,
    note: "thr == cat: hands barely move, all shape lives in the solved flights",
    fn: (hand) => {
      const s = hand === 0 ? 1 : -1
      return {
        thr: [s * 15, 0, 102],
        cat: [s * 15, 0, 102],
        carryVia: [[s * 15, 0, 99]],
        emptyVia: [[s * 15, 0, 104]],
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
  millsmess: {
    label: 'Mills mess (approx.)',
    period: 6,
    note: 'untuned keyframe table -- demonstrates authored carries, not correct MM form',
    fn: (hand, beat) => {
      if (hand === 0) return MM_TABLE[(((beat / 2) % 3) + 3) % 3]
      return mirror(MM_TABLE[(((beat - 1) / 2 + 2) % 3 + 3) % 3])
    },
  },
}
