import { buildSim, specFromChoreo } from '@gojuggle/animator-core'
import { Mesh, Quaternion, Vector3, type Object3D } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { P531 } from '../../animator-core/src/testInputs'
import { mount } from './mount'
import type { MountOpts, PropStyle } from './types'

// The real frame loop, on a renderer that draws nothing: what it was last given to draw.
let drawn: Object3D | undefined
vi.mock('three', async (original) => ({
  ...(await original<typeof import('three')>()),
  WebGLRenderer: class {
    domElement = canvas()
    setPixelRatio() {}
    setSize() {}
    setClearColor() {}
    dispose() {}
    render(scene: Object3D) {
      drawn = scene
    }
  },
}))

const canvas = (): object =>
  new Proxy(
    { style: {}, width: 1, height: 1 },
    { get: (target, key) => Reflect.get(target, key) ?? (() => canvas()), set: () => true },
  )

let frame: ((now: number) => void) | undefined
beforeEach(() => {
  vi.stubGlobal('window', { devicePixelRatio: 1 })
  vi.stubGlobal('document', { createElement: canvas })
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  vi.stubGlobal('requestAnimationFrame', (f: typeof frame) => ((frame = f), 1))
  vi.stubGlobal('cancelAnimationFrame', () => {})
})
afterEach(() => vi.unstubAllGlobals())

it('keeps which end a club is held by when only its color changes', () => {
  const spec = specFromChoreo(
    P531,
    (hand) => {
      const s = hand === 0 ? 1 : -1
      return {
        thr: [s * 7, 0, 100],
        cat: [s * 33, 0, 100],
        carryVia: [[s * 22, 0, 90]],
        emptyVia: [[s * 22, 0, 108]],
      }
    },
    2,
  )
  const { sim } = buildSim(P531, { dwellBeats: 1.2, tempo: 3, spec })
  const clubs = (colors: string[]): PropStyle => ({
    type: 'club',
    // half turns, an odd number of them in a loop
    spins: { club: { orient: '+z', axis: 'x', turns: 0.5 } },
    colors,
    overrides: {},
  })
  const palette = new Proxy({}, { get: () => ['#ffffff', '#ffffff'] })
  const opts = {
    tempo: 3,
    speed: 8,
    playing: true,
    layers: { props: true, hands: false, traces: false, body: false },
    prop: clubs(['#ff0000']),
    palette,
    overlay: false,
    background: '#000000',
    dark: true,
    debug: false,
  } as unknown as MountOpts
  const el = { appendChild() {}, clientWidth: 100, clientHeight: 100 } as unknown as HTMLElement
  const animator = mount(el, opts)
  animator.setSim(sim)
  let now = 0
  const play = (ms: number) => {
    for (const end = now + ms; now < end; now += 20) frame!(now)
  }
  /** Which way each club's body points. */
  const pointing = () => {
    const out: Vector3[] = []
    drawn!.traverse((o) => {
      if (o instanceof Mesh && Array.isArray(o.material))
        out.push(new Vector3(0, 0, 1).applyQuaternion(o.getWorldQuaternion(new Quaternion())))
    })
    return out
  }
  // on into the second lap, where two of the clubs are held the other way round
  play((1000 * (sim.loop.len + 0.5)) / (opts.tempo * opts.speed))
  const before = pointing()
  expect(before).toHaveLength(3)
  animator.setOpts({ ...opts, playing: false, prop: clubs(['#0000ff']) })
  frame!(now)
  pointing().forEach((v, i) => expect(v.distanceTo(before[i])).toBeLessThan(0.2))
})
