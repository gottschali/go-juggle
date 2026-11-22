import { describe, expect, it } from 'vitest'
import { buildSim, slotBeats } from './sim'
import { CASCADE_3, FOUNTAIN_4_3, ONE, P531 } from './testInputs'
import { sampleTrack } from './curve'
import { BODY } from './body'
import type { ChoreoEvent, ChoreoFn, SimInput } from './types'
import {
  checkBallisticResidual,
  checkContinuity,
  checkHandEqualsProp,
  checkSeamlessLoop,
} from './invariants'

// Golden-frame check pinning buildSim + sampleTrack output, so any engine
// change to this math produces a reviewed diff instead of a silent drift.
// The broader checks are invariants.test.ts and animator-presets'
// golden.test.ts and matrix.test.ts.
const cascadeChoreo: ChoreoFn = (hand): ChoreoEvent => {
  const s = hand === 0 ? 1 : -1
  return {
    thr: [s * 7, 0, 100],
    cat: [s * 33, 0, 100],
    carryVia: [[s * 22, 0, 90]],
    emptyVia: [[s * 22, 0, 108]],
  }
}

describe('buildSim + sampleTrack (531, cascade-shaped choreo)', () => {
  const { sim } = buildSim(P531, {
    dwellBeats: 1.3,
    choreo: cascadeChoreo,
    choreoPeriod: 2,
    tempo: 4,
  })

  it('samples a stable hand and ball track over one loop', () => {
    const beatDur = 1 / 4 // tempo 4 beats/sec
    const { start, len } = sim.loop
    const samples = Array.from({ length: 8 }, (_, i) => {
      const tB = start + (i / 8) * len
      return {
        tB,
        hand0: sampleTrack(sim.handSegs[0], tB, beatDur),
        ball0: sampleTrack(sim.ballSegs[0], tB, beatDur),
      }
    })
    expect(samples).toMatchSnapshot()
  })
})

describe('buildSim warnings', () => {
  it('flags reach-budget violations from the choreo function', () => {
    const farChoreo: ChoreoFn = (hand) => {
      const s = hand === 0 ? 1 : -1
      return { thr: [s * 100, 0, 100], cat: [s * 100, 0, 100], carryVia: [], emptyVia: [] }
    }
    const { warnings } = buildSim(CASCADE_3, {
      dwellBeats: 1.3,
      choreo: farChoreo,
      choreoPeriod: 2,
      tempo: 4,
    })
    expect(warnings.some((w) => w.kind === 'reach')).toBe(true)
  })

  it('flags a clamped dwell when the incoming throw forces an earlier catch', () => {
    // height 1: the incoming throw's own flight duration (1 beat) is shorter
    // than the requested 1.3-beat dwell, so dwellAt clamps to inc - 0.25.
    const { warnings } = buildSim(ONE, {
      dwellBeats: 1.3,
      choreo: cascadeChoreo,
      choreoPeriod: 2,
      tempo: 4,
    })
    expect(warnings.some((w) => w.kind === 'dwell-clamped')).toBe(true)
  })

  it('reports a clamped dwell once per beat of the pattern, not once per repeat', () => {
    const { warnings } = buildSim(ONE, {
      dwellBeats: 1.3,
      choreo: cascadeChoreo,
      choreoPeriod: 2,
      tempo: 4,
    })
    const clamped = warnings.filter((w) => w.kind === 'dwell-clamped')
    expect(clamped.length).toBeGreaterThan(0)
    expect(clamped.length).toBeLessThanOrEqual(ONE.throws.length)
  })

  it('flags prop collisions when balls occupy the same point', () => {
    const collideChoreo: ChoreoFn = () => ({
      thr: [0, 0, 100],
      cat: [0, 0, 100],
      carryVia: [[0, 0, 100]],
      emptyVia: [[0, 0, 100]],
    })
    const { warnings } = buildSim(CASCADE_3, {
      dwellBeats: 1.3,
      choreo: collideChoreo,
      choreoPeriod: 2,
      tempo: 4,
    })
    expect(warnings.some((w) => w.kind === 'collision')).toBe(true)
  })
})

describe('buildSim for a polyrhythm, on its finer grid', () => {
  const tempo = 4
  const { sim } = buildSim(FOUNTAIN_4_3, {
    dwellBeats: 1.3,
    choreo: cascadeChoreo,
    choreoPeriod: 2,
    tempo,
  })
  // three grid beats to a beat of the pattern
  const beatDur = 1 / (tempo * 3)

  it('keeps the engine invariants at the grid beat', () => {
    expect(sim.unit).toBe(3)
    expect([
      ...sim.ballSegs.flatMap((segs, i) => checkContinuity(segs, `ball ${i}`)),
      ...sim.ballSegs.flatMap((segs) => checkBallisticResidual(segs, beatDur)),
      ...checkHandEqualsProp(sim, beatDur),
      ...checkSeamlessLoop(sim, beatDur),
    ]).toEqual([])
  })

  it('times a throw by its written value, not its grid height', () => {
    // dwell is in the pattern's beats: 1.3 of them, 3.9 grid beats, so a
    // 4 (12 on the grid) flies 2.7 beats, 8.1 grid beats
    const flights = sim.ballSegs[0].filter((s) => s.kind === 'flight' && s.t0 >= sim.loop.start)
    expect(flights[0].t1 - flights[0].t0).toBeCloseTo(12 - 1.3 * 3, 6)
  })
  it('loops over whole choreography periods, counted in the pattern beats', () => {
    // a period-18 choreography is 54 grid beats, which the full period of
    // 48 grid beats does not divide: the loop takes the lcm of the two
    const longChoreo: ChoreoFn = (hand, beat) => {
      const ev = cascadeChoreo(hand, beat)
      return { ...ev, thr: [ev.thr[0] + (beat % 18), 0, 100] }
    }
    const { sim: long } = buildSim(FOUNTAIN_4_3, {
      dwellBeats: 1.3,
      choreo: longChoreo,
      choreoPeriod: 18,
      tempo,
    })
    expect(long.loop.len % (18 * 3)).toBe(0)
    expect(checkSeamlessLoop(long, beatDur)).toEqual([])
  })

  it('gives a flight its height in the pattern beats, which its spin comes from', () => {
    const heights = new Set(
      sim.ballSegs.flat().flatMap((s) => (s.kind === 'flight' ? [s.height] : [])),
    )
    expect([...heights].map((h) => +h.toFixed(3)).sort()).toEqual([4, 5.333])
  })

  it("asks the choreography about each hand's throws in turn, on the hand's own rhythm", () => {
    // the left hand throws every 8 grid beats, 2 2/3 of the pattern's: its
    // throws are the choreography's slots 1, 3, 5, 7, ... with none skipped
    expect([slotBeats(FOUNTAIN_4_3, 0), slotBeats(FOUNTAIN_4_3, 1)]).toEqual([6, 8])
    const asked: number[] = []
    buildSim(FOUNTAIN_4_3, {
      dwellBeats: 1.3,
      choreo: (hand, beat) => {
        if (hand === 1) asked.push(beat)
        return cascadeChoreo(hand, beat)
      },
      choreoPeriod: 2,
      tempo,
    })
    // (the reach check also asks about beat 0, for every hand)
    const beats = [...new Set(asked.filter((b) => b % 2 === 1))].sort((a, b) => a - b).slice(0, 6)
    expect(beats).toEqual([1, 3, 5, 7, 9, 11])
  })
})

describe('buildSim for a pattern with a hand that never throws', () => {
  // 40: the right hand juggles two in a column, the left throws only 0s
  const FORTY: SimInput = {
    period: 2,
    fullPeriod: 4,
    throws: [
      { beat: 0, hand: 0, index: 0, height: 4, to: 0, prop: 0, orbit: 0 },
      { beat: 2, hand: 0, index: 0, height: 4, to: 0, prop: 1, orbit: 0 },
    ],
  }
  const { sim } = buildSim(FORTY, {
    dwellBeats: 1.3,
    choreo: cascadeChoreo,
    choreoPeriod: 2,
    tempo: 4,
  })

  it('rests that hand at home all along', () => {
    for (const t of [0, sim.loop.start, sim.loop.start + sim.loop.len / 2]) {
      expect(sampleTrack(sim.handSegs[1], t, 1 / 4)).toEqual(BODY.handHome[1])
    }
    expect(checkSeamlessLoop(sim, 1 / 4)).toEqual([])
  })
})
