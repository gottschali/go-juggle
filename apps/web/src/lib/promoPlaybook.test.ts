import { buildSim, sampleTrack, type Segment, type Sim } from '@gojuggle/animator-core'
import { beforeAll, describe, expect, it } from 'vitest'
import { joinScenes, PLAYBOOK } from './promoPlaybook'

describe('the promotion video', () => {
  let sim: Sim
  let starts: number[]
  beforeAll(async () => {
    const routine = await joinScenes(PLAYBOOK)
    expect(routine.opts.spec.problems).toEqual([])
    sim = buildSim(routine.input, { ...routine.opts, minBeats: 0 }).sim
    starts = routine.starts
  })
  const beatDur = (t: number) => 1 / sim.tempoAt!(t)
  const sceneAt = (t: number) =>
    PLAYBOOK[
      Math.max(
        0,
        starts.findLastIndex((s) => s <= t),
      )
    ].label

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
    for (let t = starts[0]; t < sim.loop.start; t += 1 / 20) {
      const at = sim.ballSegs.flatMap((segs) =>
        segs[0].t0 <= t ? [sampleTrack(segs, t, beatDur(t))] : [],
      )
      for (const [i, p] of at.entries())
        for (const q of at.slice(i + 1))
          if (Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 4) met.add(sceneAt(t))
    }
    expect([...met]).toEqual([])
  })
})
