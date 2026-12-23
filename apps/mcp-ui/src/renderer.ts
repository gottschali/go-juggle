import {
  BODY,
  ORBIT_COLORS,
  buildSim,
  dwellPctToBeats,
  sampleTrack,
  simInputFromLadder,
  type LadderInput,
  type Sim,
  type Vec3,
} from '@gojuggle/animator-core'
import { PRESETS, specFor } from '@gojuggle/animator-presets'

export interface PatternInfo {
  notation: string
  name?: string
  props: number
  period: number
  max_height: number
  is_prime: boolean
  is_excited: boolean
  flags?: {
    Sync?: boolean
    Multiplex?: boolean
    Passing?: boolean
    Polyrhythm?: boolean
  }
}

export interface PatternPayload {
  notation: string
  info: PatternInfo
  ladder: LadderInput & {
    jugglers?: number
    beats?: number
    incoming?: LadderInput['throws']
  }
  speed?: number
  preset?: string
  links?: {
    info?: string
    animator?: string
    gif?: string
    image?: string
  }
}

export interface Bounds {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export interface PlayerState {
  payload: PatternPayload
  presetKey: string
  tempo: number
  dwellBeats: number
  sim: Sim | null
  bounds: Bounds
}

const DEFAULT_TEMPO = 4
const DEFAULT_DWELL_PCT = 60
// Trail samples per beat: enough that an arc is drawn as a smooth curve
// rather than a zig-zag between a few far-apart samples.
const TRAIL_SAMPLES_PER_BEAT = 16

export function presetsForNotation(notation: string): { value: string; label: string }[] {
  return Object.entries(PRESETS)
    .filter(([, p]) => !p.auto?.pattern || p.auto.pattern === notation)
    .map(([value, p]) => ({ value, label: p.label }))
}

export function createPlayerState(payload: PatternPayload, presetKey = 'cascade'): PlayerState {
  const validPreset =
    presetKey in PRESETS &&
    (!PRESETS[presetKey].auto?.pattern || PRESETS[presetKey].auto?.pattern === payload.notation)
      ? presetKey
      : 'cascade'
  const preset = PRESETS[validPreset]
  const tempo = preset.auto?.tempo ?? DEFAULT_TEMPO
  const dwellBeats = preset.auto?.dwell ?? dwellPctToBeats(DEFAULT_DWELL_PCT)

  if (payload.info.flags?.Passing) {
    return {
      payload,
      presetKey: validPreset,
      tempo,
      dwellBeats,
      sim: null,
      bounds: computePassingBounds(payload.ladder),
    }
  }

  const input = simInputFromLadder(payload.ladder)
  const { sim } = buildSim(input, {
    dwellBeats,
    spec: specFor(input, { preset: validPreset }),
    tempo,
  })

  return {
    payload,
    presetKey: validPreset,
    tempo,
    dwellBeats,
    sim,
    bounds: computeSimBounds(sim, tempo),
  }
}

function computeSimBounds(sim: Sim, tempo: number): Bounds {
  const unit = sim.unit ?? 1
  const beatDur = 1 / (tempo * unit)
  let minX = BODY.shoulders[1][0] - 25
  let maxX = BODY.shoulders[0][0] + 25
  let minZ = BODY.hipZ - 10
  let maxZ = BODY.topZ + 20

  const steps = Math.max(48, Math.ceil(sim.loop.len * 8))
  for (let i = 0; i < steps; i++) {
    const t = sim.loop.start + (i / steps) * sim.loop.len
    for (const segs of sim.ballSegs) {
      const [x, , z] = sampleTrack(segs, t, beatDur)
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minZ = Math.min(minZ, z)
      maxZ = Math.max(maxZ, z)
    }
    for (const segs of sim.handSegs) {
      if (segs.length === 0) continue
      const [x, , z] = sampleTrack(segs, t, beatDur)
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minZ = Math.min(minZ, z)
      maxZ = Math.max(maxZ, z)
    }
  }

  return { minX: minX - 18, maxX: maxX + 18, minZ: minZ - 16, maxZ: maxZ + 22 }
}

function computePassingBounds(ladder: PatternPayload['ladder']): Bounds {
  const jugglers = Math.max(1, ladder.jugglers ?? 2)
  let minX = -jugglers * 80
  let maxX = jugglers * 80
  let maxZ = 180
  for (const t of ladder.throws) {
    if (t.height <= 0) continue
    const flight = Math.max(t.height - 0.8, 0.35)
    maxZ = Math.max(maxZ, 100 + (flight * flight * 980) / 8)
  }
  return { minX, maxX, minZ: 40, maxZ: maxZ + 30 }
}

export function drawSimulationFrame(
  ctx: CanvasRenderingContext2D,
  state: PlayerState,
  elapsedSec: number,
  width: number,
  height: number,
  dark: boolean,
): void {
  ctx.clearRect(0, 0, width, height)

  const pad = 18
  const availW = Math.max(1, width - pad * 2)
  const availH = Math.max(1, height - pad * 2)
  const spanX = Math.max(1, state.bounds.maxX - state.bounds.minX)
  const spanZ = Math.max(1, state.bounds.maxZ - state.bounds.minZ)
  const scale = Math.min(availW / spanX, availH / spanZ)
  const offX = pad + (availW - spanX * scale) / 2 - state.bounds.minX * scale
  const offY = pad + (availH - spanZ * scale) / 2 + state.bounds.maxZ * scale

  const toPx = (x: number, z: number): [number, number] => [offX + x * scale, offY - z * scale]

  if (!state.sim) {
    drawPassingFrame(ctx, state, elapsedSec, toPx, scale, dark)
    return
  }

  const sim = state.sim
  const unit = sim.unit ?? 1
  const beatDur = 1 / (state.tempo * unit)
  const loopSec = sim.loop.len * beatDur
  const loopT = loopSec > 0 ? ((elapsedSec % loopSec) + loopSec) % loopSec : 0
  const beat = sim.loop.start + loopT / beatDur

  const bodyStroke = dark ? 'rgba(220, 226, 235, 0.35)' : 'rgba(31, 31, 31, 0.28)'
  const handFill = dark ? '#ced4da' : '#495057'

  // Faint orbit paths over the loop.
  for (let b = 0; b < sim.balls.length; b++) {
    const color = ORBIT_COLORS[sim.balls[b].orbit % ORBIT_COLORS.length]
    ctx.save()
    ctx.strokeStyle = color
    ctx.globalAlpha = 0.22
    ctx.lineWidth = Math.max(1.5, scale * 1.4)
    ctx.beginPath()
    const trailSamples = Math.max(96, Math.ceil(sim.loop.len * TRAIL_SAMPLES_PER_BEAT))
    for (let i = 0; i <= trailSamples; i++) {
      const tb = sim.loop.start + (i / trailSamples) * sim.loop.len
      const [x, , z] = sampleTrack(sim.ballSegs[b], tb, beatDur)
      const [px, py] = toPx(x, z)
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.stroke()
    ctx.restore()
  }

  // Juggler figure + arms to hands.
  const handPositions: [Vec3, Vec3] = [
    sim.handSegs[0].length > 0 ? sampleTrack(sim.handSegs[0], beat, beatDur) : BODY.handHome[0],
    sim.handSegs[1].length > 0 ? sampleTrack(sim.handSegs[1], beat, beatDur) : BODY.handHome[1],
  ]

  drawJugglerBody(ctx, toPx, scale, handPositions, bodyStroke)

  // Hands.
  const handR = Math.max(4, scale * 3.5)
  ctx.fillStyle = handFill
  for (const hp of handPositions) {
    const [hx, hy] = toPx(hp[0], hp[2])
    ctx.beginPath()
    ctx.arc(hx, hy, handR, 0, Math.PI * 2)
    ctx.fill()
  }

  // Props.
  const ballR = Math.max(5.5, Math.min(16, scale * 4.5))
  for (let b = 0; b < sim.balls.length; b++) {
    const [x, y, z] = sampleTrack(sim.ballSegs[b], beat, beatDur)
    const [px, py] = toPx(x, z)
    const depthScale = 1 + y * 0.0025
    const r = Math.max(4, ballR * depthScale)
    ctx.fillStyle = ORBIT_COLORS[sim.balls[b].orbit % ORBIT_COLORS.length]
    ctx.beginPath()
    ctx.arc(px, py, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = dark ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.6)'
    ctx.lineWidth = 1.25
    ctx.stroke()
  }
}

function drawJugglerBody(
  ctx: CanvasRenderingContext2D,
  toPx: (x: number, z: number) => [number, number],
  scale: number,
  hands: [Vec3, Vec3],
  strokeStyle: string,
): void {
  const [rShoulder, lShoulder] = BODY.shoulders
  const [rHip, lHip] = BODY.hips
  const headCenterZ = (BODY.chinZ + BODY.topZ) / 2
  const headR = Math.max(6, ((BODY.topZ - BODY.chinZ) / 2) * scale)

  ctx.save()
  ctx.strokeStyle = strokeStyle
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.lineWidth = Math.max(2, scale * 2.5)

  // Head.
  const [hx, hy] = toPx(0, headCenterZ)
  ctx.beginPath()
  ctx.arc(hx, hy, headR, 0, Math.PI * 2)
  ctx.stroke()

  // Torso outline.
  const [rsx, rsy] = toPx(rShoulder[0], rShoulder[2])
  const [lsx, lsy] = toPx(lShoulder[0], lShoulder[2])
  const [rhx, rhy] = toPx(rHip[0], rHip[2])
  const [lhx, lhy] = toPx(lHip[0], lHip[2])
  ctx.beginPath()
  ctx.moveTo(rsx, rsy)
  ctx.lineTo(lsx, lsy)
  ctx.lineTo(lhx, lhy)
  ctx.lineTo(rhx, rhy)
  ctx.closePath()
  ctx.stroke()

  // Arms (shoulder -> elbow bend -> hand).
  for (let h = 0; h < 2; h++) {
    const sh = BODY.shoulders[h]
    const hd = hands[h]
    const sign = h === 0 ? 1 : -1
    const elbowX = (sh[0] + hd[0]) / 2 + sign * 8
    const elbowZ = Math.min(sh[2], hd[2]) - 10
    const [sx, sy] = toPx(sh[0], sh[2])
    const [ex, ey] = toPx(elbowX, elbowZ)
    const [px, py] = toPx(hd[0], hd[2])
    ctx.beginPath()
    ctx.moveTo(sx, sy)
    ctx.lineTo(ex, ey)
    ctx.lineTo(px, py)
    ctx.stroke()
  }
  ctx.restore()
}

function drawPassingFrame(
  ctx: CanvasRenderingContext2D,
  state: PlayerState,
  elapsedSec: number,
  toPx: (x: number, z: number) => [number, number],
  scale: number,
  dark: boolean,
): void {
  const ladder = state.payload.ladder
  const jugglers = Math.max(1, ladder.jugglers ?? 2)
  const beats = Math.max(1, ladder.beats ?? ladder.full_period)
  const beatDur = 1 / state.tempo
  const loopSec = beats * beatDur
  const tBeat = loopSec > 0 ? (((elapsedSec % loopSec) + loopSec) % loopSec) / beatDur : 0

  const handX = (hand: number) => {
    const j = Math.floor(hand / 2)
    const center = (j - (jugglers - 1) / 2) * 140
    return center + (hand % 2 === 0 ? 22 : -22)
  }

  // Draw hands.
  ctx.fillStyle = dark ? '#ced4da' : '#495057'
  for (let h = 0; h < jugglers * 2; h++) {
    const [px, py] = toPx(handX(h), 100)
    ctx.beginPath()
    ctx.arc(px, py, Math.max(4, scale * 3), 0, Math.PI * 2)
    ctx.fill()
  }

  // Draw active props across incoming + main throws.
  const allThrows = [...(ladder.incoming ?? []), ...ladder.throws]
  const ballR = Math.max(5.5, Math.min(14, scale * 4.2))
  for (const th of allThrows) {
    if (th.height <= 0) continue
    const dt = tBeat - th.beat
    if (dt < 0 || dt >= th.height) continue
    const flight = Math.max(th.height - 0.8, 0.35)
    const x0 = handX(th.hand)
    const x1 = handX(th.to)
    let x = x1
    let z = 100
    if (dt < flight) {
      const u = dt / flight
      x = x0 + (x1 - x0) * u
      const T = flight * beatDur
      const tau = dt * beatDur
      z = 100 + ((980 * T) / 2) * tau - (980 / 2) * tau * tau
    }
    const [px, py] = toPx(x, z)
    ctx.fillStyle = ORBIT_COLORS[th.orbit % ORBIT_COLORS.length]
    ctx.beginPath()
    ctx.arc(px, py, ballR, 0, Math.PI * 2)
    ctx.fill()
  }
}
