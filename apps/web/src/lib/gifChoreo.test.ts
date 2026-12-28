import {
  buildSim,
  choreoFromEvents,
  eventsFromChoreo,
  sampleTrack,
  simInputFromLadder,
  specFromChoreo,
  type ChoreoFn,
  type EventChoreo,
  type Vec3,
} from '@gojuggle/animator-core'
import { PRESETS } from '@gojuggle/animator-presets'
import { describe, expect, it } from 'vitest'
import animations from '../../../../internal/builtin/data/libraryofjuggling-animation.json' with { type: 'json' }
import { fetchLadder } from '../api/siteswap'
import { cleanChoreo } from './animatorSettings'
import { readJugglingGif, type GifFrame } from './gifChoreo'

// Frames drawn the way Juggling Lab draws a GIF, from our own animator's
// motion: a still head and torso, each arm two lines from the shoulder to
// the hand, the balls red discs on top. Reading them back has to give the
// movement they were drawn from.

const W = 400
const H = 450
const PX_PER_CM = 4.13
const MIDDLE = 200
const SHOULDER_Y = 148
const REST_Y = SHOULDER_Y + 40 * PX_PER_CM
const BALL_R = 4.5 * PX_PER_CM

type Px = [number, number]
/** The juggler faces us: their right hand (positive x) is on the left of the picture. */
const toPx = (p: Vec3): Px => [MIDDLE - p[0] * PX_PER_CM, REST_Y - (p[2] - 100) * PX_PER_CM]

class Canvas {
  data = new Uint8ClampedArray(W * H * 4).fill(255)
  set(x: number, y: number, rgb: [number, number, number]) {
    const [px, py] = [Math.round(x), Math.round(y)]
    if (px < 0 || py < 0 || px >= W || py >= H) return
    const i = 4 * (py * W + px)
    ;[this.data[i], this.data[i + 1], this.data[i + 2]] = rgb
  }
  line(a: Px, b: Px) {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])) || 1
    for (let i = 0; i <= n; i++)
      this.set(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n, [0, 0, 0])
  }
  disc(c: Px, r: number) {
    for (let y = Math.floor(c[1] - r); y <= c[1] + r; y++)
      for (let x = Math.floor(c[0] - r); x <= c[0] + r; x++)
        if ((x - c[0]) ** 2 + (y - c[1]) ** 2 <= r * r) this.set(x, y, [255, 0, 0])
  }
}

/** The elbow of an arm from shoulder s to hand h, bent down and out. */
function elbow(s: Px, h: Px, out: number): Px {
  const len = 31 * PX_PER_CM
  const d = Math.hypot(h[0] - s[0], h[1] - s[1])
  const m: Px = [(s[0] + h[0]) / 2, (s[1] + h[1]) / 2]
  if (d >= 2 * len) return m
  const k = Math.sqrt(len * len - (d / 2) ** 2) / d
  // the perpendicular's two ends: the one out to the arm's side, and lower
  const c1: Px = [m[0] - (h[1] - s[1]) * k, m[1] + (h[0] - s[0]) * k]
  const c2: Px = [m[0] + (h[1] - s[1]) * k, m[1] - (h[0] - s[0]) * k]
  const score = (c: Px) => out * (c[0] - MIDDLE) + c[1]
  return score(c1) > score(c2) ? c1 : c2
}

/**
 * The frames of `choreo` on siteswap `pattern` over one loop of the hands,
 * about a frame every `dt` seconds: as many as make the loop seamless.
 */
async function draw(pattern: string, choreo: ChoreoFn, period: number, tempo: number, dt: number) {
  const input = simInputFromLadder(await fetchLadder(pattern, 'full'))
  const { sim } = buildSim(input, {
    dwellBeats: 1,
    spec: specFromChoreo(input, choreo, period),
    tempo,
  })
  const beatDur = 1 / tempo
  const frames: GifFrame[] = []
  const n = Math.round((sim.pathLen * beatDur) / dt)
  const step = (sim.pathLen * beatDur) / n
  const shoulders: [Px, Px] = [
    [MIDDLE - 23 * PX_PER_CM, SHOULDER_Y],
    [MIDDLE + 23 * PX_PER_CM, SHOULDER_Y],
  ]
  for (let i = 0; i < n; i++) {
    const t = sim.loop.start + (i * step) / beatDur
    const c = new Canvas()
    // the head and torso, the same in every frame
    for (let a = 0; a < 2 * Math.PI; a += 0.01)
      c.set(MIDDLE + 40 * Math.cos(a), 75 + 52 * Math.sin(a), [0, 0, 0])
    const waistY = REST_Y + 5 * PX_PER_CM
    c.line(shoulders[0], shoulders[1])
    c.line(shoulders[0], [MIDDLE - 17 * PX_PER_CM, waistY])
    c.line(shoulders[1], [MIDDLE + 17 * PX_PER_CM, waistY])
    c.line([MIDDLE - 17 * PX_PER_CM, waistY], [MIDDLE + 17 * PX_PER_CM, waistY])
    for (const hand of [0, 1]) {
      const hp = toPx(sampleTrack(sim.handSegs[hand], t, beatDur))
      const s = shoulders[hand]
      const e = elbow(s, hp, hand === 0 ? -1 : 1)
      c.line(s, e)
      c.line(e, hp)
    }
    for (const segs of sim.ballSegs) c.disc(toPx(sampleTrack(segs, t, beatDur)), BALL_R)
    frames.push({ width: W, height: H, data: c.data })
  }
  return { frames, step }
}

/** The largest gap, in cm, between two movements' throw and catch points (`axes` of x, y, z), over the best rotation of the slots. */
function gap(got: EventChoreo, want: EventChoreo, axes: number[]): number {
  const B = want.events[0].length
  let best = Infinity
  for (let r = 0; r < B; r++) {
    let worst = 0
    for (const h of [0, 1])
      for (let j = 0; j < B; j++) {
        const a = got.events[h][(j + r) % got.events[h].length]
        const b = want.events[h][j]
        for (const k of axes)
          worst = Math.max(worst, Math.abs(a.thr[k] - b.thr[k]), Math.abs(a.cat[k] - b.cat[k]))
      }
    best = Math.min(best, worst)
  }
  return best
}

// Every pixel of every frame is drawn and read, which a busy machine takes seconds for.
describe('reading a Juggling Lab GIF', { timeout: 30_000 }, () => {
  it('reads a cascade: its throws and catches, the tempo, the balls', async () => {
    const cascade = PRESETS.cascade
    // played 1.6 times slower than real time, as the Library of Juggling's GIFs are
    const { frames, step } = await draw('3', cascade.fn, cascade.period, 4, 0.03)
    const read = readJugglingGif(frames, 1.6 * step, '3')
    expect(read.balls).toBe(3)
    expect(read.tempo).toBeCloseTo(4, 0)
    expect(read.slowdown).toBeCloseTo(1.6, 1)
    expect(read.offBeat).toBe(false)
    const want = eventsFromChoreo(cascade.fn, read.doc.period)
    // a catch is smooth, the hand moving with the ball, so it is found to a
    // frame: about 5 cm of a falling ball's way at 0.03 s a frame
    expect(gap(read.doc, want, [0, 2])).toBeLessThan(6)
  })

  it('tells the hands apart in a Mills mess, where they cross', async () => {
    const mills = PRESETS.millsmess
    const { frames, step } = await draw('3', mills.fn, mills.period, 3.5, 0.03)
    const read = readJugglingGif(frames, step, '3')
    expect(read.offBeat).toBe(false)
    // sideways only: where the arms cross the animator moves the hands up or down
    expect(gap(read.doc, eventsFromChoreo(mills.fn, read.doc.period), [0])).toBeLessThan(3)
  })

  // two balls in one hand are drawn as one, and the throws are off the
  // siteswap's beats: read by their order, from the hands the arms give
  it('reads a multiplex', async () => {
    const compressedOlas = cleanChoreo(animations.tricks['3balltricks/CompressedOlas'].choreo)!
    const { frames, step } = await draw('[31]23', choreoFromEvents(compressedOlas), 6, 3, 0.03)
    // the GIF begins just as the two balls part
    const read = readJugglingGif([...frames.slice(24), ...frames.slice(0, 24)], step, '[31]23')
    expect(read.balls).toBe(3)
    expect(read.offBeat).toBe(false)
  })

  it('says why when there is no juggler', () => {
    const blank: GifFrame = { width: 20, height: 20, data: new Uint8ClampedArray(1600).fill(255) }
    expect(() => readJugglingGif(Array(10).fill(blank), 0.05, '3')).toThrow(/no juggler/)
  })
})
