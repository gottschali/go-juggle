import {
  sampleTrack,
  type Segment,
  type Sim,
  ARM_CLEARANCE_CM,
  COLLISION_DIST_CM,
  checkArmClearance,
} from '@gojuggle/animator-core'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildRun, PLAYBOOK, type PromoRun } from './promoPlaybook'

describe('the promotion video', () => {
  let run: PromoRun
  let sim: Sim
  let starts: number[]
  beforeAll(async () => {
    run = await buildRun(PLAYBOOK)
    sim = run.sim
    starts = run.acts.map((a) => a.beat)
  })
  const beatDur = (t: number) => 1 / sim.tempoAt!(t)
  const sceneAt = (t: number) =>
    PLAYBOOK[
      Math.max(
        0,
        starts.findLastIndex((s) => s <= t),
      )
    ].label

  it('bursts all ten teapots before catching the opening three balls', () => {
    const { ending } = run
    expect(ending.falls.filter(Boolean)).toHaveLength(10)
    const caught = ending.caught.filter((c) => c !== null)
    expect(caught).toHaveLength(3)
    for (const c of caught) {
      expect(c.at).toBeGreaterThan(ending.empty)
      expect(c.at).toBeLessThan(ending.over)
    }
    const times = run.secondsAt(0.6)
    expect(times.at(-1)! - times.at(-2)!).toBeCloseTo(ending.over / 0.6)
  })

  it('keeps the arms apart through Chops and both Mills Mess transitions', () => {
    for (const [i, a] of PLAYBOOK.entries()) {
      if (!/Chops|Mills Mess/.test(a.label)) continue
      const start = starts[i]
      const scene = { ...sim, loop: { ...sim.loop, start }, pathLen: starts[i + 1] - start }
      expect(
        checkArmClearance(scene, beatDur(start), undefined, ARM_CLEARANCE_CM),
        a.label,
      ).toEqual([])
    }
  })

  it('plays every scene in one go: no hand or prop jumps', () => {
    const jumps = (name: string, segs: Segment[]) =>
      segs.slice(1).flatMap((b, i) => {
        const a = segs[i]
        const p = sampleTrack([a], a.t1, beatDur(a.t1))
        const q = sampleTrack([b], b.t0, beatDur(b.t0))
        const d = Math.hypot(...p.map((x, k) => x - q[k]))
        return Math.abs(a.t1 - b.t0) > 1e-6 || d > 0.2 ? [`${name} in ${sceneAt(b.t0)}`] : []
      })
    expect([
      ...sim.handSegs.flatMap((segs, hand) => jumps(`hand ${hand}`, segs)),
      ...sim.ballSegs.flatMap((segs, prop) => jumps(`prop ${prop}`, segs)),
    ]).toEqual([])
  })

  it('keeps the props apart', () => {
    const met = new Set<string>()
    for (let t = starts[0]; t < run.ending.beat; t += 1 / 40) {
      const at = sim.ballSegs.flatMap((segs) =>
        segs[0].t0 <= t ? [sampleTrack(segs, t, beatDur(t))] : [],
      )
      for (const [i, p] of at.entries())
        for (const q of at.slice(i + 1))
          if (Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < COLLISION_DIST_CM)
            met.add(sceneAt(t))
    }
    expect([...met]).toEqual([])
  })
})
