import type * as THREE from 'three'
import type { Line2 } from 'three/examples/jsm/lines/Line2.js'
import type { Sim } from '@gojuggle/animator-core'
import type { Rig } from './rig'

export interface TraceEntry {
  line: Line2
  arr: Float32Array
  count: number
}

export interface ThreeState {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  grid: THREE.GridHelper
  rig: Rig
  hands: THREE.Mesh[]
  balls: THREE.Mesh[]
  traces: TraceEntry[]
}

export interface Layers {
  props: boolean
  hands: boolean
  traces: boolean
  body: boolean
  floor: boolean
}

export interface CamState {
  theta: number
  phi: number
  radius: number
  thetaT: number
  phiT: number
  radiusT: number
  pan: THREE.Vector3
  panT: THREE.Vector3
}

/** Options an animator-three instance re-reads every animation frame. */
export interface MountOpts {
  tempo: number
  /** Wall-clock playback multiplier, independent of `tempo`'s physical pace. */
  speed: number
  walk: number
  playing: boolean
  layers: Layers
  follow: boolean
  overlay: boolean
  /** Scene background color (any CSS color string) -- host apps should read this from their own theme (e.g. Mantine's `--mantine-color-body`) so the canvas matches the page exactly, not an approximation. */
  background: string
  /** Selects the floor grid's light/dark palette; independent of `background` since the grid has no page-level equivalent to match. */
  dark: boolean
}

export interface AnimatorThreeHandle {
  /** Rebuilds the per-ball/trace scene objects for a new (or cleared) sim. */
  setSim(sim: Sim | null): void
  /** Latest render options, re-read every frame by the animation loop. */
  setOpts(opts: MountOpts): void
  /** Resets every ball's trace buffer without touching the current sim. */
  clearTraces(): void
  /** Nudges the playback clock by one beat; a no-op while playing. */
  stepBeats(dir: 1 | -1, tempo: number): void
  /** Nudges the playback clock by a fixed small time step; a no-op while playing. */
  stepFrame(dir: 1 | -1): void
  /** Re-frames the camera on the current sim, same as the built-in double-click reset. */
  resetCamera(): void
  /** Stops the render loop, removes listeners, disposes GPU resources. */
  dispose(): void
}
