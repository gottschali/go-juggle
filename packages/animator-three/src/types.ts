import type * as THREE from 'three'
import type { Line2 } from 'three/examples/jsm/lines/Line2.js'
import type { Sim, Vec3 } from '@gojuggle/animator-core'
import type { PropType } from './props'

export type { PropType } from './props'

/**
 * One orbit trace, drawn as a wide `Line2` (screen-space linewidth, unlike the
 * 1px-clamped `THREE.Line`). `arr` holds the sampled points; `inst`/`ib` are the
 * per-segment interleaved buffer Line2 actually renders, filled incrementally
 * from `arr` as the trace grows (see mount.ts's tick loop).
 */
export interface TraceEntry {
  line: Line2
  arr: Float32Array
  inst: Float32Array
  ib: THREE.InstancedInterleavedBuffer
  count: number
}

export interface ThreeState {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  hands: THREE.Mesh[]
  balls: THREE.Mesh[]
  traces: TraceEntry[]
}

export interface Layers {
  props: boolean
  hands: boolean
  traces: boolean
  body: boolean
}

/**
 * An axis in the throwing hand's frame, as in Varkor's rotation notation:
 * `x` points out to the throwing hand's side, `y` up, `z` forward. Being the
 * hand's, a left hand's throw is the right hand's mirrored.
 */
export type SpinAxis = 'x' | 'y' | 'z'

/** A direction along a SpinAxis: `+z` forward, `-z` back to the juggler. */
export type SpinDirection = `${'+' | '-'}${SpinAxis}`

/**
 * How a prop leaves the hand and turns in the air (Varkor's notation:
 * `{ orient: '+z', axis: 'x' }` is `zx`, a club's normal throw).
 *
 * - `orient`: where the prop's symmetry axis points at release: a club's
 *   body, the face of a ring.
 * - `axis`: what it turns around; none for a flat (no spin).
 * - Normal turning is the top toward the juggler (`x`), the inner side toward
 *   the juggler (`y`), or the top inward (`z`). `reverse` turns the other
 *   way, and so does a negative `orient` (both cancel out, as in Varkor's).
 * - `turns`: whole or half turns in the air, the same for every throw of
 *   height 2 or more; `'auto'` (the default) from the throw's height, a 3 a
 *   single and a 5 a double.
 */
export interface Spin {
  orient: SpinDirection
  axis?: SpinAxis
  reverse?: boolean
  turns?: number | 'auto'
}

/** Per-prop override of the global defaults, keyed by ball id in PropStyle.overrides. */
export interface PropOverride {
  type?: PropType
  /** CSS color string; overrides the ball's default color (PropStyle.colorBy). */
  color?: string
  /** Spin for just this prop; overrides the one for its type. */
  spin?: Spin
}

/**
 * Appearance of the props (and their orbit traces). `type` is the global
 * default shape and `colors` the default palette, cycled by a ball's orbit
 * index so same-orbit balls match (or by its id, `colorBy: 'prop'`, so each
 * prop has its own color); `overrides` swaps the
 * shape and/or color of an individual ball by id. `spins` picks the spin for
 * whichever balls resolve to a type, the type's own default (PROPS) where it
 * has none. A ball is symmetric and never turned.
 */
export interface PropStyle {
  type: PropType
  spins?: Partial<Record<PropType, Spin>>
  colors: string[]
  /** What picks a prop's default color from `colors`: its orbit (the default), or the prop itself. */
  colorBy?: 'orbit' | 'prop'
  overrides: Record<number, PropOverride>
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

/**
 * The scene's own colors (CSS color strings), next to the props' in
 * PropStyle.colors. Host apps pass theirs so the scene matches the rest of
 * the app; DEFAULT_PALETTE otherwise.
 */
export interface ScenePalette {
  /** The hand pads, seen while a hand is empty. */
  hands: string
  /** Choreography-editor handles, by kind. */
  editor: Record<EditorPointKind, string>
  /** Choreography-editor hand paths: hand 0 (right), then hand 1 (left). */
  handPaths: [string, string]
}

/** What the front camera frames: the pattern by default (a low cascade fills the view), or the whole juggler too. */
export interface CameraFrame {
  /** The juggler from head to feet, not only the props' paths. */
  body?: boolean
}

/** Options an animator-three instance re-reads every animation frame. */
export interface MountOpts {
  /** What the camera frames, read whenever it frames (a new pattern, a double click). */
  frame?: CameraFrame
  tempo: number
  /** Wall-clock playback multiplier, independent of `tempo`'s physical pace. */
  speed: number
  playing: boolean
  layers: Layers
  /** Prop shape + per-orbit color palette; re-read on setOpts (geometry rebuilt only on a type change). */
  prop: PropStyle
  /** The scene's colors; re-read on setOpts. */
  palette: ScenePalette
  overlay: boolean
  /** Scene background color (any CSS color string) -- host apps should read this from their own theme (e.g. Mantine's `--mantine-color-body`) so the canvas matches the page exactly, not an approximation. */
  background: string
  /** Selects the editor's light/dark rim and grid color; independent of `background`. */
  dark: boolean
  /**
   * Debug overlays: a scene-origin coordinate-axes gizmo, plus each dwell
   * carry's Bezier control polygon (chord, clamped/raw handles, control-point
   * markers) and catch/throw velocity arrows. Off by default.
   */
  debug: boolean
  /**
   * Called, while playing, with each whole sim beat the clock passes, the
   * beats the throws are made on: what a metronome ticks with. A beat is
   * counted from the sim's start, so beat mod the input's fullPeriod is the
   * input's beat; the beats of the input's entry are negative.
   */
  onBeat?: (beat: number) => void
  /**
   * Called with true as a start (AnimatorThreeHandle.playStart) begins, the
   * props at rest in the hands, and with false when they are about to be thrown,
   * the animator is paused or the start is gone.
   */
  onStartRest?: (resting: boolean) => void
  /**
   * URL of the rigged humanoid glTF the juggler is drawn with (a Mixamo-style
   * bone set, see mannequin.ts). Read once at mount. Until it has loaded, or
   * without one, only the hand pads are drawn.
   */
  figureUrl?: string
  /**
   * The prop shown as selected, by its ball id: its whole path over the loop
   * is drawn and the other props and their traces fade. Null or left out for none.
   */
  selectedProp?: number | null
  /**
   * The stretch of the selected prop's path to draw, from and to sim beats
   * (one hold and the throw after it, say); null or left out for its whole loop.
   */
  selectedSpan?: [number, number] | null
  /**
   * Called when the scene is clicked or tapped without a drag, with the prop
   * nearest the pointer, or null where none is near. Left out, a click picks nothing.
   */
  onPickProp?: (id: number | null) => void
}

/** Fixed camera viewpoints a host can cycle through. 'front' re-frames to fit the sim. */
export type CameraView = 'front' | 'side' | 'bird' | 'frog' | 'pov'

export type EditorPointKind = 'thr' | 'cat' | 'carryVia' | 'emptyVia'

/** One draggable choreography control point shown by the editor overlay. */
export interface EditorPoint {
  /** Opaque stable key; drag callbacks report it back unparsed. */
  id: string
  kind: EditorPointKind
  hand: number
  pos: Vec3
}

/**
 * Choreography-editor overlay state (dev tool, see PatternAnimator's
 * `choreoEdit`): draggable control-point handles plus the hand-path curves
 * sampled from the current sim's handSegs.
 */
export interface EditorState {
  points: EditorPoint[]
  /**
   * Beat length of the hand-path window drawn from loop.start; pass the
   * pattern/choreo lcm to avoid overdrawing identical loops. Defaults to
   * (and is clamped to) loop.len.
   */
  windowBeats?: number
  /** Id of the currently-selected point (from the host's editor panel); rendered enlarged/haloed. */
  selectedId?: string | null
  /**
   * A grid's cell in cm: drawn in the plane points are dragged in, and the
   * drags snap to it. Left out or 0, no grid.
   */
  grid?: number
  /** Fired once on drag start (pos unchanged, acts as selection) and on every drag move. */
  onMove(id: string, pos: Vec3): void
  /**
   * Fired on a click on a hand path, where the host may add a point; left
   * out, the paths offer none.
   */
  onAddPoint?(spot: EditorPathSpot): void
}

/** The way a point added on a hand path shapes: the hold before a throw, or the empty way after it. */
export type ViaPart = 'carryVia' | 'emptyVia'

/** A spot on a hand path the pointer picked (EditorState.onAddPoint). */
export interface EditorPathSpot {
  hand: 0 | 1
  /** The sim beat of the throw of the event whose way it is on. */
  beat: number
  part: ViaPart
  pos: Vec3
  /** When the hand passes it, as a fraction of its part's time (ChoreoEvent's carryT, emptyT). */
  t: number
}

/** One scene-space warning marker (a billboarded caution icon) the editor overlay can pin. */
export interface WarningMarker {
  pos: Vec3
  /** Violation kind (reach/collision/...); shown as a legend, not rendered per-glyph. */
  kind: string
}

/** The playback clock against the sim's loop, in beats. */
export interface AnimatorTiming {
  /** The clock, from the loop's start: 0 to loopBeats. */
  beat: number
  /** The whole loop, after which every prop is back where it began. */
  loopBeats: number
  /** One period of the hands' movement: the shortest stretch that repeats with the props told apart by nothing but place. */
  pathBeats: number
}

export interface AnimatorThreeHandle {
  /**
   * Rebuilds the per-ball/trace scene objects for a new (or cleared) sim.
   * `soft` swaps the sim in place -- keeping clock, camera, meshes and
   * traces -- when only choreography geometry changed (same ball count);
   * used for live control-point drags, falls back to a full rebuild.
   */
  setSim(sim: Sim | null, opts?: { soft?: boolean }): void
  /** Shows/updates the choreography editor overlay, or hides it (null). */
  setEditor(state: EditorState | null): void
  /** Pins billboarded caution markers at scene positions (e.g. reach-budget violations); [] clears them. */
  setWarningMarkers(markers: WarningMarker[]): void
  /** Latest render options, re-read every frame by the animation loop. */
  setOpts(opts: MountOpts): void
  /** Resets every ball's trace buffer without touching the current sim. */
  clearTraces(): void
  /** Nudges the playback clock by one beat; a no-op while playing. */
  stepBeats(dir: 1 | -1): void
  /** Nudges the playback clock by a fixed small time step; a no-op while playing. */
  stepFrame(dir: 1 | -1): void
  /**
   * Puts the playback clock at a beat of the loop (taken modulo its length),
   * for a host that drives the time itself; playing on moves it from there.
   */
  seekBeats(beats: number): void
  /**
   * Plays from the start: the props rest in the hands a moment, then
   * are thrown, the opening running into the loop. Paused, it waits at the rest.
   */
  playStart(): void
  /** Where the clock is, and the loop's lengths; null before there is a sim. */
  timing(): AnimatorTiming | null
  /** Re-frames the camera on the current sim, same as the built-in double-click reset. */
  resetCamera(): void
  /** Moves the camera (damped) to a fixed preset viewpoint; 'front' re-frames on the sim like resetCamera. */
  setCameraView(view: CameraView): void
  /** The live WebGL canvas, for host-driven video recording (`captureStream`). */
  getCanvas(): HTMLCanvasElement
  /** Renders the current frame and returns it as a PNG data URL (renderer keeps `preserveDrawingBuffer`). */
  snapshot(): string
  /** Stops the render loop, removes listeners, disposes GPU resources. */
  dispose(): void
}
