// go-juggle animator -- P0 prototype harness (rev 2)
// Dev-only: articulated juggler (2-bone IK arms, legs, proportioned body),
// factory + statue presets, damped orbit/pan/pinch camera. Pure prototype --
// not the @gojuggle/animator-* package split (docs/ANIMATOR_WORKPLAN.md M2).
// Engine here is throwaway; invariants get ported properly at M3.

import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import {
  ActionIcon,
  Alert,
  Button,
  Chip,
  Divider,
  Group,
  Paper,
  Popover,
  Select,
  Slider,
  Stack,
  Switch,
  Text,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core'
import { GearIcon } from '@phosphor-icons/react/dist/icons/Gear'
import { PauseIcon } from '@phosphor-icons/react/dist/icons/Pause'
import { PlayIcon } from '@phosphor-icons/react/dist/icons/Play'
import { SkipBackIcon } from '@phosphor-icons/react/dist/icons/SkipBack'
import { SkipForwardIcon } from '@phosphor-icons/react/dist/icons/SkipForward'

// ─────────────────────────── engine (pure; beats internal, seconds via beatDur) ─────
const G = 980 // cm/s²

type Vec3 = [number, number, number]

function parseSiteswap(s: string): number[] {
  const vals: number[] = []
  for (const c of s.trim()) {
    if (/[0-9]/.test(c)) vals.push(+c)
    else if (/[a-z]/i.test(c)) vals.push(c.toLowerCase().charCodeAt(0) - 87)
    else throw new Error(`bad char '${c}'`)
  }
  if (!vals.length) throw new Error('empty pattern')
  const n = vals.length
  if (vals.reduce((a, b) => a + b, 0) % n) throw new Error('invalid: non-integer mean')
  if (new Set(vals.map((v, i) => (i + v) % n)).size !== n) throw new Error('invalid: collision')
  return vals
}

function orbitDecomposition(vals: number[]) {
  const n = vals.length
  const orbitOf = new Array(n).fill(-1)
  const cycles: number[][] = []
  for (let i = 0; i < n; i++) {
    if (orbitOf[i] !== -1 || vals[i] === 0) continue
    const cyc: number[] = []
    let j = i
    while (orbitOf[j] === -1) {
      orbitOf[j] = cycles.length
      cyc.push(j)
      j = (j + vals[j]) % n
    }
    cycles.push(cyc)
  }
  return { orbitOf, cycles }
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)
const lcm = (a: number, b: number) => (a / gcd(a, b)) * b

interface ChoreoEvent {
  thr: Vec3
  cat: Vec3
  carryVia: Vec3[]
  emptyVia: Vec3[]
}
type ChoreoFn = (hand: number, beat: number) => ChoreoEvent

interface FlightSeg {
  t0: number
  t1: number
  kind: 'flight'
  p0: Vec3
  p1: Vec3
}
interface CarrySeg {
  t0: number
  t1: number
  kind: 'carry'
  pts: Vec3[]
}
type Segment = FlightSeg | CarrySeg

interface Ball {
  id: number
  orbit: number
}

interface Sim {
  balls: Ball[]
  ballSegs: Segment[][]
  handSegs: [Segment[], Segment[]]
  cycles: number[][]
  loop: { start: number; len: number }
}

function buildSim(
  vals: number[],
  { dwellBeats, choreo, choreoPeriod }: { dwellBeats: number; choreo: ChoreoFn; choreoPeriod: number },
): Sim {
  const n = vals.length
  const { orbitOf, cycles } = orbitDecomposition(vals)
  const maxT = Math.max(...vals)
  const simBeats = 200 + 6 * maxT

  const landing = new Map<number, { ball: number; h: number }>()
  const balls: Ball[] = []
  const throws: { beat: number; hand: number; ball: number; h: number }[] = []
  const incoming = new Map<number, number>()
  for (let b = 0; b < simBeats + maxT + 1; b++) {
    const h = vals[b % n]
    if (h === 0) continue
    let ball: number
    const inc = landing.get(b)
    if (inc !== undefined) {
      ball = inc.ball
      incoming.set(b, inc.h)
      landing.delete(b)
    } else {
      ball = balls.length
      balls.push({ id: ball, orbit: orbitOf[b % n] })
    }
    landing.set(b + h, { ball, h })
    throws.push({ beat: b, hand: b % 2, ball, h })
  }

  const dwellAt = (b: number) => {
    const inc = incoming.get(b)
    let d = Math.min(dwellBeats, 1.9)
    if (inc !== undefined) d = Math.min(d, inc - 0.25)
    return Math.max(d, 0.1)
  }

  const ballSegs: Segment[][] = balls.map(() => [])
  const handThrows: [typeof throws, typeof throws] = [[], []]
  for (const t of throws) handThrows[t.hand].push(t)

  for (const t of throws) {
    const landBeat = t.beat + t.h
    if (landBeat > simBeats + maxT) continue
    const dLand = dwellAt(landBeat)
    const catchBeat = landBeat - dLand
    const cLand = choreo(landBeat % 2, landBeat)
    ballSegs[t.ball].push({
      t0: t.beat,
      t1: catchBeat,
      kind: 'flight',
      p0: choreo(t.hand, t.beat).thr,
      p1: cLand.cat,
    })
    ballSegs[t.ball].push({
      t0: catchBeat,
      t1: landBeat,
      kind: 'carry',
      pts: [cLand.cat, ...cLand.carryVia, cLand.thr],
    })
  }
  for (const segs of ballSegs) segs.sort((a, b) => a.t0 - b.t0)

  const handSegs: [Segment[], Segment[]] = [[], []]
  for (const hand of [0, 1] as const) {
    const ts = handThrows[hand]
    for (let i = 0; i < ts.length; i++) {
      const b = ts[i].beat
      const d = dwellAt(b)
      const c = choreo(hand, b)
      handSegs[hand].push({ t0: b - d, t1: b, kind: 'carry', pts: [c.cat, ...c.carryVia, c.thr] })
      if (i + 1 < ts.length) {
        const b2 = ts[i + 1].beat
        const d2 = dwellAt(b2)
        const c2 = choreo(hand, b2)
        handSegs[hand].push({
          t0: b,
          t1: b2 - d2,
          kind: 'carry',
          pts: [c.thr, ...c.emptyVia, c2.cat],
        })
      }
    }
  }

  const L = lcm(lcm(n, 2), choreoPeriod)
  const start = Math.ceil((3 * maxT + 4) / L) * L
  const rawEnd = simBeats - 3 * maxT - 4
  const loopLen = Math.max(Math.floor((rawEnd - start) / L) * L, L)
  return { balls, ballSegs, handSegs, cycles, loop: { start, len: loopLen } }
}

// centripetal Catmull–Rom (Barry–Goldman), chain parameter u ∈ [0,1]
function crEval(pts: Vec3[], u: number): Vec3 {
  if (pts.length === 1) return pts[0]
  if (pts.length === 2) return lerp3(pts[0], pts[1], u)
  const P = [pts[0], ...pts, pts[pts.length - 1]]
  const knots = [0]
  for (let i = 1; i < P.length; i++) {
    const d = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2])
    knots.push(knots[i - 1] + Math.max(Math.sqrt(d), 1e-6))
  }
  const tA = knots[1]
  const tB = knots[knots.length - 2]
  const t = tA + u * (tB - tA)
  let i = 1
  while (i < knots.length - 3 && t > knots[i + 1]) i++
  const [t0, t1, t2, t3] = [knots[i - 1], knots[i], knots[i + 1], knots[i + 2]]
  const [P0, P1, P2, P3] = [P[i - 1], P[i], P[i + 1], P[i + 2]]
  const A1 = lerp3(P0, P1, (t - t0) / (t1 - t0))
  const A2 = lerp3(P1, P2, (t - t1) / (t2 - t1))
  const A3 = lerp3(P2, P3, (t - t2) / (t3 - t2))
  const B1 = lerp3(A1, A2, (t - t0) / (t2 - t0))
  const B2 = lerp3(A2, A3, (t - t1) / (t3 - t1))
  return lerp3(B1, B2, (t - t1) / (t2 - t1))
}
const lerp3 = (a: Vec3, b: Vec3, u: number): Vec3 => [
  a[0] + (b[0] - a[0]) * u,
  a[1] + (b[1] - a[1]) * u,
  a[2] + (b[2] - a[2]) * u,
]

function sampleSeg(seg: Segment, tB: number, beatDur: number): Vec3 {
  const u = Math.min(1, Math.max(0, (tB - seg.t0) / (seg.t1 - seg.t0)))
  if (seg.kind === 'carry') return crEval(seg.pts, u)
  const T = (seg.t1 - seg.t0) * beatDur
  const tau = u * T
  const [x0, y0, z0] = seg.p0
  const [x1, y1, z1] = seg.p1
  return [
    x0 + (x1 - x0) * u,
    y0 + (y1 - y0) * u,
    z0 + ((z1 - z0) / T + (G * T) / 2) * tau - (G / 2) * tau * tau,
  ]
}

function sampleTrack(segs: Segment[], tB: number, beatDur: number): Vec3 {
  let lo = 0
  let hi = segs.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (segs[mid].t0 <= tB) lo = mid
    else hi = mid - 1
  }
  return sampleSeg(segs[lo], tB, beatDur)
}

// ─────────────────────────── choreography presets ───────────────────────────────────
// x lateral (+ = juggler's right), y forward, z up. cm. Juggling Lab convention.
const MM_TABLE: ChoreoEvent[] = [
  // approximate Mills mess keyframes, right hand; untuned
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

interface Preset {
  label: string
  period: number
  note?: string
  auto?: { pattern?: string; dwell?: number; tempo?: number }
  fn: ChoreoFn
}

const PRESETS: Record<string, Preset> = {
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

const QUICK_PATTERNS = ['3', '42', '441', '531', '51', '97531']

const ORBIT_COLORS = [
  '#4fc3f7',
  '#ffb74d',
  '#81c784',
  '#f06292',
  '#ba68c8',
  '#ffd54f',
  '#e57373',
  '#64b5f6',
]
const TRACE_CAP = 6000

// ─────────────────────────── juggler rig helpers ────────────────────────────────────
const UP_Y = new THREE.Vector3(0, 1, 0)

function setLimb(mesh: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3) {
  const dir = new THREE.Vector3().subVectors(b, a)
  const len = Math.max(dir.length(), 1e-4)
  mesh.position.copy(a).addScaledVector(dir, 0.5)
  mesh.scale.set(1, len, 1)
  mesh.quaternion.setFromUnitVectors(UP_Y, dir.multiplyScalar(1 / len))
}

// analytic two-bone IK: shoulder S → elbow → target T, elbow pushed toward `hint`
function solveElbow(
  S: THREE.Vector3,
  T0: THREE.Vector3,
  a: number,
  b: number,
  hint: THREE.Vector3,
): [THREE.Vector3, THREE.Vector3] {
  let T = T0
  const d = new THREE.Vector3().subVectors(T, S)
  let L = d.length()
  const Lmax = a + b - 0.5
  if (L > Lmax) {
    T = S.clone().addScaledVector(d, Lmax / L)
    d.subVectors(T, S)
    L = Lmax
  }
  const n = d.multiplyScalar(1 / L)
  const cos = Math.min(1, Math.max(-1, (a * a + L * L - b * b) / (2 * a * L)))
  const r = a * cos
  const h = a * Math.sqrt(Math.max(0, 1 - cos * cos))
  const u = hint.clone().addScaledVector(n, -hint.dot(n))
  if (u.lengthSq() < 1e-6) u.set(0, 0, -1)
  u.normalize()
  return [S.clone().addScaledVector(n, r).addScaledVector(u, h), T]
}

const SHOULDER: Vec3[] = [
  [17, -9, 146],
  [-17, -9, 146],
] // local, body plane behind the juggling plane
const ARM = { upper: 33, fore: 31, r: 3.1 }
const ELBOW_HINT = [new THREE.Vector3(1.2, -0.5, -1), new THREE.Vector3(-1.2, -0.5, -1)]

interface Rig {
  body: THREE.Group
  arms: { upper: THREE.Mesh; fore: THREE.Mesh; elbow: THREE.Mesh }[]
}

function buildJuggler(scene: THREE.Scene): Rig {
  const skin = new THREE.MeshStandardMaterial({ color: 0x8a93a5, roughness: 0.85 })
  const cloth = new THREE.MeshStandardMaterial({ color: 0x3b4657, roughness: 0.95 })

  const body = new THREE.Group()
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(10.5, 13, 46, 14), cloth)
  torso.rotation.x = Math.PI / 2
  torso.position.set(0, -11, 122)
  const hips = new THREE.Mesh(new THREE.SphereGeometry(12.5, 14, 10), cloth)
  hips.position.set(0, -11, 98)
  hips.scale.set(1.1, 0.8, 0.7)
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.8, 8, 8), skin)
  neck.rotation.x = Math.PI / 2
  neck.position.set(0, -10, 150)
  const head = new THREE.Mesh(new THREE.SphereGeometry(8.6, 18, 14), skin)
  head.position.set(0, -9, 163)
  body.add(torso, hips, neck, head)
  for (const s of [1, -1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 3.4, 92, 10), cloth)
    leg.rotation.x = Math.PI / 2
    leg.position.set(s * 8.5, -11.5, 49)
    const foot = new THREE.Mesh(new THREE.BoxGeometry(8, 16, 5), skin)
    foot.position.set(s * 8.5, -7, 2.5)
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(4.6, 10, 8), cloth)
    shoulder.position.set(...SHOULDER[s === 1 ? 0 : 1])
    body.add(leg, foot, shoulder)
  }
  scene.add(body)

  // arms live at scene level (targets are world-space hand positions)
  const arms = [0, 1].map(() => {
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(ARM.r, ARM.r * 0.85, 1, 8), cloth)
    const fore = new THREE.Mesh(new THREE.CylinderGeometry(ARM.r * 0.85, ARM.r * 0.7, 1, 8), skin)
    const elbow = new THREE.Mesh(new THREE.SphereGeometry(ARM.r * 1.05, 8, 6), cloth)
    scene.add(upper, fore, elbow)
    return { upper, fore, elbow }
  })
  return { body, arms }
}

interface TraceEntry {
  line: THREE.Line
  arr: Float32Array
  count: number
}

interface ThreeState {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  grid: THREE.GridHelper
  rig: Rig
  hands: THREE.Mesh[]
  balls: THREE.Mesh[]
  traces: TraceEntry[]
}

interface Layers {
  props: boolean
  hands: boolean
  traces: boolean
  body: boolean
  floor: boolean
}

interface CamState {
  theta: number
  phi: number
  radius: number
  thetaT: number
  phiT: number
  radiusT: number
  pan: THREE.Vector3
  panT: THREE.Vector3
}

interface Opts {
  tempo: number
  walk: number
  playing: boolean
  layers: Layers
  follow: boolean
  overlay: boolean
}

// ─────────────────────────── component ──────────────────────────────────────────────
export function PatternAnimatorHarness() {
  const mountRef = useRef<HTMLDivElement>(null)
  const threeRef = useRef<ThreeState | null>(null)
  const simRef = useRef<Sim | null>(null)
  const clockRef = useRef({ tSec: 0, last: null as number | null, prevTB: -1 })
  const camRef = useRef<CamState>({
    theta: -Math.PI / 2,
    phi: 1.28,
    radius: 340,
    thetaT: -Math.PI / 2,
    phiT: 1.28,
    radiusT: 340,
    pan: new THREE.Vector3(0, 0, 112),
    panT: new THREE.Vector3(0, 0, 112),
  })
  const optsRef = useRef<Opts | null>(null)

  const [ssText, setSsText] = useState('531')
  const [applied, setApplied] = useState('531')
  const [preset, setPreset] = useState('cascade')
  const [dwell, setDwell] = useState(1.3)
  const [tempo, setTempo] = useState(4.0)
  // Locomotion has no UI control (removed -- an ad-hoc/experimental axis
  // per docs/ANIMATOR_WORKPLAN.md, not a tested surface); the sim/tick code
  // still threads a `walk` value through, fixed at 0 (no-op).
  const walk = 0
  const [playing, setPlaying] = useState(true)
  const [layers, setLayers] = useState<Layers>({
    props: true,
    hands: true,
    traces: true,
    body: true,
    floor: true,
  })
  const [follow, setFollow] = useState(true)
  const [overlay, setOverlay] = useState(false)
  const [clearTick, setClearTick] = useState(0)

  useEffect(() => {
    optsRef.current = { tempo, walk, playing, layers, follow, overlay }
  })

  // Derived, not effect-driven state: sim/error are pure functions of
  // (applied, preset, dwell). A separate effect below syncs the three.js
  // scene objects when `sim` changes.
  const { sim, error } = useMemo(() => {
    try {
      const vals = parseSiteswap(applied)
      const p = PRESETS[preset]
      return { sim: buildSim(vals, { dwellBeats: dwell, choreo: p.fn, choreoPeriod: p.period }), error: '' }
    } catch (e) {
      return { sim: null, error: e instanceof Error ? e.message : String(e) }
    }
  }, [applied, preset, dwell])

  const choosePreset = (key: string) => {
    setPreset(key)
    const auto = PRESETS[key].auto
    if (auto) {
      if (auto.pattern) {
        setSsText(auto.pattern)
        setApplied(auto.pattern)
      }
      if (auto.dwell) setDwell(auto.dwell)
      if (auto.tempo) setTempo(auto.tempo)
    }
  }

  // one-time three.js setup
  useEffect(() => {
    const mount = mountRef.current
    if (!mount) return
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    mount.appendChild(renderer.domElement)
    renderer.domElement.style.touchAction = 'none'
    renderer.domElement.style.cursor = 'grab'

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(45, 1, 1, 6000)
    camera.up.set(0, 0, 1)

    scene.add(new THREE.AmbientLight(0xffffff, 0.55))
    const dir = new THREE.DirectionalLight(0xffffff, 0.8)
    dir.position.set(150, -220, 320)
    scene.add(dir)

    const grid = new THREE.GridHelper(1600, 50, 0x334155, 0x1b2436)
    grid.rotation.x = Math.PI / 2
    scene.add(grid)

    const rig = buildJuggler(scene)

    const handMat = new THREE.MeshStandardMaterial({ color: 0xd7dde7, roughness: 0.55 })
    const hands = [0, 1].map(() => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(4.4, 12, 10), handMat)
      m.scale.set(1.15, 1.15, 0.6)
      scene.add(m)
      return m
    })

    threeRef.current = { renderer, scene, camera, grid, rig, hands, balls: [], traces: [] }

    const resize = () => {
      const w = mount.clientWidth
      const h = mount.clientHeight
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(mount)
    resize()

    // ── damped orbit / pan / pinch controls ──
    const el = renderer.domElement
    const pointers = new Map<number, { x: number; y: number; button: number; shift: boolean }>()
    let pinchDist = 0
    const camBasis = () => {
      const c = camRef.current
      const fwd = new THREE.Vector3(
        Math.sin(c.phi) * Math.cos(c.theta),
        Math.sin(c.phi) * Math.sin(c.theta),
        Math.cos(c.phi),
      ).negate() // camera looks toward -offset
      const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 0, 1)).normalize()
      const upv = new THREE.Vector3().crossVectors(right, fwd).normalize()
      return { right, upv }
    }
    const down = (e: PointerEvent) => {
      el.setPointerCapture(e.pointerId)
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button, shift: e.shiftKey })
      if (pointers.size === 2) {
        const [p, q] = [...pointers.values()]
        pinchDist = Math.hypot(p.x - q.x, p.y - q.y)
      }
      el.style.cursor = 'grabbing'
    }
    const move = (e: PointerEvent) => {
      const p = pointers.get(e.pointerId)
      if (!p) return
      const dx = e.clientX - p.x
      const dy = e.clientY - p.y
      const c = camRef.current
      if (pointers.size === 2) {
        p.x = e.clientX
        p.y = e.clientY
        const [a, b] = [...pointers.values()]
        const d = Math.hypot(a.x - b.x, a.y - b.y)
        if (pinchDist > 0) c.radiusT = Math.min(2000, Math.max(70, c.radiusT * (pinchDist / d)))
        pinchDist = d
        const { right, upv } = camBasis()
        const k = c.radius * 0.0009
        c.panT.addScaledVector(right, -dx * 0.5 * k).addScaledVector(upv, dy * 0.5 * k)
        return
      }
      p.x = e.clientX
      p.y = e.clientY
      const panning = p.shift || p.button === 1 || p.button === 2
      if (panning) {
        const { right, upv } = camBasis()
        const k = c.radius * 0.0012
        c.panT.addScaledVector(right, -dx * k).addScaledVector(upv, dy * k)
      } else {
        c.thetaT -= dx * 0.0052
        c.phiT = Math.min(1.55, Math.max(0.12, c.phiT - dy * 0.0052))
      }
    }
    const up = (e: PointerEvent) => {
      pointers.delete(e.pointerId)
      if (pointers.size < 2) pinchDist = 0
      if (pointers.size === 0) el.style.cursor = 'grab'
    }
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      camRef.current.radiusT = Math.min(2000, Math.max(70, camRef.current.radiusT * Math.exp(e.deltaY * 0.0011)))
    }
    const dbl = () => {
      const c = camRef.current
      c.thetaT = -Math.PI / 2
      c.phiT = 1.28
      c.radiusT = 340
      c.panT.set(0, 0, 112)
    }
    const ctx = (e: MouseEvent) => e.preventDefault()
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener('wheel', wheel, { passive: false })
    el.addEventListener('dblclick', dbl)
    el.addEventListener('contextmenu', ctx)

    // ── animation loop ──
    let raf: number
    const shoulderW = (i: number, offY: number) =>
      new THREE.Vector3(SHOULDER[i][0], SHOULDER[i][1] + offY, SHOULDER[i][2])
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      const T = threeRef.current
      const sim = simRef.current
      const clock = clockRef.current
      const o = optsRef.current
      const c = camRef.current
      if (!T || !o) return
      if (clock.last == null) clock.last = now
      const dt = Math.min((now - clock.last) / 1000, 0.1)
      clock.last = now

      // damped camera
      const k = 1 - Math.exp(-11 * dt)
      c.theta += (c.thetaT - c.theta) * k
      c.phi += (c.phiT - c.phi) * k
      c.radius += (c.radiusT - c.radius) * k
      c.pan.lerp(c.panT, k)

      if (!sim) {
        T.renderer.render(T.scene, T.camera)
        return
      }
      if (o.playing) clock.tSec += dt

      const beatDur = 1 / o.tempo
      const loopSec = sim.loop.len / o.tempo
      const local = ((clock.tSec % loopSec) + loopSec) % loopSec
      const tB = sim.loop.start + local * o.tempo
      const offY = o.walk * local
      if (tB < clock.prevTB)
        for (const tr of T.traces) {
          tr.count = 0
          tr.line.geometry.setDrawRange(0, 0)
        }
      clock.prevTB = tB

      sim.balls.forEach((_ball, i) => {
        const p = sampleTrack(sim.ballSegs[i], tB, beatDur)
        T.balls[i].position.set(p[0], p[1] + offY, p[2])
        T.balls[i].visible = o.layers.props
        const tr = T.traces[i]
        tr.line.visible = o.layers.traces
        if (o.layers.traces && o.playing && tr.count < TRACE_CAP) {
          tr.arr.set([p[0], p[1] + offY, p[2]], tr.count * 3)
          tr.count++
          tr.line.geometry.setDrawRange(0, tr.count)
          tr.line.geometry.attributes.position.needsUpdate = true
        }
      })

      const showBody = o.layers.body && !o.overlay
      for (const hand of [0, 1] as const) {
        const p = sampleTrack(sim.handSegs[hand], tB, beatDur)
        const target = new THREE.Vector3(p[0], p[1] + offY, p[2])
        T.hands[hand].position.copy(target)
        T.hands[hand].visible = o.layers.hands
        const arm = T.rig.arms[hand]
        arm.upper.visible = arm.fore.visible = arm.elbow.visible = showBody
        if (showBody) {
          const S = shoulderW(hand, offY)
          const [E, Tt] = solveElbow(S, target, ARM.upper, ARM.fore, ELBOW_HINT[hand])
          setLimb(arm.upper, S, E)
          setLimb(arm.fore, E, Tt)
          arm.elbow.position.copy(E)
        }
      }

      T.rig.body.position.set(0, offY, 0)
      T.rig.body.visible = showBody
      T.grid.visible = o.layers.floor && !o.overlay
      T.scene.background = o.overlay ? null : new THREE.Color(0x0b0e14)

      const tgt = c.pan.clone()
      if (o.follow) tgt.y += offY
      T.camera.position.set(
        tgt.x + c.radius * Math.sin(c.phi) * Math.cos(c.theta),
        tgt.y + c.radius * Math.sin(c.phi) * Math.sin(c.theta),
        tgt.z + c.radius * Math.cos(c.phi),
      )
      T.camera.lookAt(tgt)
      T.renderer.render(T.scene, T.camera)
    }
    raf = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      el.removeEventListener('wheel', wheel)
      el.removeEventListener('dblclick', dbl)
      el.removeEventListener('contextmenu', ctx)
      renderer.dispose()
      mount.removeChild(renderer.domElement)
    }
  }, [])

  // (re)build per-ball scene objects when the sim changes
  useEffect(() => {
    const T = threeRef.current
    if (!T) return
    for (const m of T.balls) {
      T.scene.remove(m)
      m.geometry.dispose()
      ;(m.material as THREE.Material).dispose()
    }
    for (const tr of T.traces) {
      T.scene.remove(tr.line)
      tr.line.geometry.dispose()
      ;(tr.line.material as THREE.Material).dispose()
    }
    if (!sim) {
      T.balls = []
      T.traces = []
      simRef.current = null
      return
    }
    T.balls = sim.balls.map((b) => {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(4.2, 20, 14),
        new THREE.MeshStandardMaterial({ color: ORBIT_COLORS[b.orbit % ORBIT_COLORS.length], roughness: 0.35 }),
      )
      T.scene.add(mesh)
      return mesh
    })
    T.traces = sim.balls.map((b) => {
      const arr = new Float32Array(TRACE_CAP * 3)
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(arr, 3))
      geo.setDrawRange(0, 0)
      const line = new THREE.Line(
        geo,
        new THREE.LineBasicMaterial({
          color: ORBIT_COLORS[b.orbit % ORBIT_COLORS.length],
          transparent: true,
          opacity: 0.85,
        }),
      )
      line.frustumCulled = false
      T.scene.add(line)
      return { line, arr, count: 0 }
    })
    simRef.current = sim
    clockRef.current = { tSec: 0, last: null, prevTB: -1 }
  }, [sim])

  // Routed through state + an effect (rather than mutating threeRef directly
  // from the click handler) so the trace buffers are only ever touched from
  // inside an effect, alongside the setup/rebuild effects above.
  useEffect(() => {
    if (clearTick === 0) return
    // Imperative three.js buffers owned by the setup effect above; this
    // compiler-oriented rule doesn't have a good escape hatch for that
    // ownership model, and this is dev-harness code, not the production package.
    /* eslint-disable react-hooks/immutability */
    for (const tr of threeRef.current?.traces ?? []) {
      tr.count = 0
      tr.line.geometry.setDrawRange(0, 0)
    }
    /* eslint-enable react-hooks/immutability */
  }, [clearTick])
  const clearTraces = () => setClearTick((c) => c + 1)
  const activeLayerKeys = (Object.keys(layers) as (keyof Layers)[]).filter((k) => layers[k])
  const handleLayersChange = (keys: string[]) => {
    const next = { ...layers }
    for (const k of Object.keys(next) as (keyof Layers)[]) next[k] = keys.includes(k)
    setLayers(next)
  }

  // Nudge the clock directly rather than through state: the tick() loop
  // (in the setup effect above) reads clockRef every animation frame
  // regardless of React render, so no state trigger is needed to make a step
  // visible -- unlike clearTraces, clockRef isn't touched by any effect this
  // could race with.
  const stepBeats = (dir: 1 | -1) => {
    const sim = simRef.current
    if (!sim) return
    const beatDur = 1 / tempo
    const loopSec = sim.loop.len / tempo
    const clock = clockRef.current
    clock.tSec = (((clock.tSec + dir * beatDur) % loopSec) + loopSec) % loopSec
  }

  return (
    <div style={{ position: 'relative', height: 'calc(100vh - 96px)' }}>
      <div ref={mountRef} style={{ position: 'absolute', inset: 0 }} />

      {error ? (
        <Alert
          color="red"
          title="Invalid pattern"
          style={{ position: 'absolute', top: 12, left: 12, maxWidth: 320, zIndex: 10 }}
        >
          {error}
        </Alert>
      ) : null}

      <Popover width={320} position="bottom-end" withArrow shadow="md">
        <Popover.Target>
          <Tooltip label="Animator settings">
            <ActionIcon
              size="lg"
              variant="default"
              aria-label="Animator settings"
              style={{ position: 'absolute', top: 12, right: 12, zIndex: 10 }}
            >
              <GearIcon size={18} />
            </ActionIcon>
          </Tooltip>
        </Popover.Target>
        <Popover.Dropdown style={{ maxHeight: 'calc(100vh - 140px)', overflowY: 'auto' }}>
          <Stack gap="sm">
            <Title order={5}>Settings</Title>

            <Stack gap={4}>
              <Text size="xs" fw={600} tt="uppercase" c="dimmed">
                Siteswap pattern
              </Text>
              <Group gap="xs" wrap="nowrap">
                <TextInput
                  size="xs"
                  style={{ flex: 1 }}
                  value={ssText}
                  onChange={(e) => setSsText(e.currentTarget.value)}
                  onKeyDown={(e) => e.key === 'Enter' && setApplied(ssText)}
                />
                <Button size="xs" onClick={() => setApplied(ssText)}>
                  Apply
                </Button>
              </Group>
              <Chip.Group
                value={applied}
                onChange={(v) => {
                  if (typeof v !== 'string') return
                  setSsText(v)
                  setApplied(v)
                }}
              >
                <Group gap={6}>
                  {QUICK_PATTERNS.map((p) => (
                    <Chip key={p} value={p} size="xs">
                      {p}
                    </Chip>
                  ))}
                </Group>
              </Chip.Group>
            </Stack>

            <Divider />

            <Stack gap={4}>
              <Text size="xs" fw={600} tt="uppercase" c="dimmed">
                Choreography
              </Text>
              <Select
                size="xs"
                value={preset}
                onChange={(v) => v && choosePreset(v)}
                allowDeselect={false}
                data={Object.entries(PRESETS).map(([k, v]) => ({ value: k, label: v.label }))}
              />
              {PRESETS[preset].note ? (
                <Text size="xs" c="dimmed" style={{ lineHeight: 1.4 }}>
                  {PRESETS[preset].note}
                </Text>
              ) : null}
            </Stack>

            <Divider />

            <Stack gap={2}>
              <Text size="xs" c="dimmed">
                Dwell: {dwell.toFixed(2)} beats
              </Text>
              <Slider size="xs" min={0.4} max={1.9} step={0.05} value={dwell} onChange={setDwell} label={null} />
            </Stack>
            <Stack gap={2}>
              <Text size="xs" c="dimmed">
                Tempo: {tempo.toFixed(1)} beats/s
              </Text>
              <Slider size="xs" min={2} max={6} step={0.1} value={tempo} onChange={setTempo} label={null} />
            </Stack>

            <Divider />

            <Stack gap={6}>
              <Text size="xs" fw={600} tt="uppercase" c="dimmed">
                Layers
              </Text>
              <Chip.Group multiple value={activeLayerKeys} onChange={handleLayersChange}>
                <Group gap={6}>
                  <Chip value="props" size="xs">Props</Chip>
                  <Chip value="hands" size="xs">Hands</Chip>
                  <Chip value="traces" size="xs">Traces</Chip>
                  <Chip value="body" size="xs">Body</Chip>
                  <Chip value="floor" size="xs">Floor</Chip>
                </Group>
              </Chip.Group>
              <Group gap="md">
                <Switch
                  size="xs"
                  label="Follow cam"
                  checked={follow}
                  onChange={(e) => setFollow(e.currentTarget.checked)}
                />
                <Switch
                  size="xs"
                  label="Overlay"
                  checked={overlay}
                  onChange={(e) => setOverlay(e.currentTarget.checked)}
                />
              </Group>
              <Button size="xs" variant="subtle" onClick={clearTraces} style={{ alignSelf: 'flex-start' }}>
                Clear traces
              </Button>
            </Stack>

            <Divider />
            <Text size="xs" c="dimmed" style={{ lineHeight: 1.5 }}>
              Drag orbit · shift/right-drag pan · wheel/pinch zoom · double-click reset.
            </Text>
          </Stack>
        </Popover.Dropdown>
      </Popover>

      <Paper
        withBorder
        shadow="md"
        radius="xl"
        p={4}
        style={{ position: 'absolute', bottom: 16, left: '50%', transform: 'translateX(-50%)', zIndex: 10 }}
      >
        <Group gap={4}>
          <Tooltip label="Step back one beat">
            <ActionIcon
              size="lg"
              variant="subtle"
              disabled={playing}
              aria-label="Step back one beat"
              onClick={() => stepBeats(-1)}
            >
              <SkipBackIcon size={18} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label={playing ? 'Pause' : 'Play'}>
            <ActionIcon
              size="lg"
              variant="filled"
              aria-label={playing ? 'Pause' : 'Play'}
              onClick={() => setPlaying((p) => !p)}
            >
              {playing ? <PauseIcon size={18} /> : <PlayIcon size={18} />}
            </ActionIcon>
          </Tooltip>
          <Tooltip label="Step forward one beat">
            <ActionIcon
              size="lg"
              variant="subtle"
              disabled={playing}
              aria-label="Step forward one beat"
              onClick={() => stepBeats(1)}
            >
              <SkipForwardIcon size={18} />
            </ActionIcon>
          </Tooltip>
        </Group>
      </Paper>
    </div>
  )
}
