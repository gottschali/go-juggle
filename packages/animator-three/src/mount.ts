import * as THREE from 'three'
import { Line2 } from 'three/examples/jsm/lines/Line2.js'
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import {
  advanceStart,
  atRest,
  BODY,
  carryDebug,
  COLLISION_DIST_CM,
  gripAt,
  heldEnd,
  HAND_POSES,
  sampleArmLift,
  sampleHandPose,
  solvePose,
  sampleSeg,
  sampleStart,
  sampleTrack,
  segmentAt,
  segmentU,
  startClock,
  playLap,
  thrownSpin,
  waitingProps,
  type CarrySeg,
  type FlightSeg,
  type HandHold,
  type Segment,
  type Sim,
  type StartClock,
  type Vec3,
  type WaitingProp,
} from '@gojuggle/animator-core'
import { backAt, dropAt, fallAt, openAt, palmAt, restBeat, shardsFor } from './ending'
import { loadRiggedModel, type RiggedModel } from './mannequin'
import type { HandGrip } from './fingers'
import { looksOf, blendAt, resolveProps, type Look, type ResolvedProp } from './looks'
import {
  PROPS,
  PROP_COLOR,
  PROP_TYPES,
  flightPose,
  poseProp,
  type PropMotion,
  reachDir,
} from './props'
import type {
  Act,
  AnimatorThreeHandle,
  CamState,
  EditorPathSpot,
  EditorPointKind,
  EditorState,
  MountOpts,
  PropType,
  ScenePalette,
  ThreeState,
  ViaPart,
} from './types'

export { PROP_TYPES }
const TRACE_CAP = 6000
// Orbit-trace line width in screen pixels. Line2 honours this on every backend
// (a plain THREE.Line's `linewidth` is clamped to 1 by most WebGL/ANGLE drivers).
const TRACE_WIDTH_PX = 3
// ... and in an act of a run, which is seen as a film, on a small screen.
const ACT_TRACE_WIDTH_PX = 7
// How big a prop is in the pile in a hand at a start, across and up.
const PILE_RADII: [number, number] = [COLLISION_DIST_CM / 2, COLLISION_DIST_CM / 2]
// Fixed wall-clock frame step for the harness's frame-level scrub control,
// independent of tempo/speed -- ~1 frame at 120fps.
const FRAME_STEP_SEC = 1 / 120
// Fixed beat interval for trace sampling, independent of display refresh
// rate/tempo/speed -- see the sub-sampling loop in the tick function.
const TRACE_STEP_BEATS = 0.02
// The selected prop's whole path: wider than a trace, sampled this finely.
const SELECTED_PATH_WIDTH_PX = 5
const SELECTED_PATH_STEP_BEATS = 0.02
// How faint the props that are not selected, and their traces, are drawn.
const UNSELECTED_OPACITY = 0.25
// A click picks the prop within this many pixels of it, so a moving prop is easy to hit.
const PICK_RADIUS_PX = 28
// A press that moves further than this is a drag (orbiting), not a click.
const CLICK_SLOP_PX = 6
/** The time between two of the dots along a hand path, in the pattern's beats. */
const TICK_BEATS = 1 / 8
/** How near (px) the pointer must be to a hand path for a click to add a point there. */
const PATH_PICK_PX = 8

// The scene's default colors. Control-point handles are colored by role
// (release/catch/carry-via/empty-via); the hand-path curves by hand (0 =
// right per the engine's beat-parity convention, jif-io/jlChoreo.ts). The
// hand-path colors sit in the hue gaps of the default prop palette (a broad
// pastel rainbow: blues/orange/green/pink/purple/yellow/red) -- a deep teal
// (~170) and a bright magenta (~305) that no ball trace uses, so hand paths
// stay tellable-apart from orbits when both layers are on.
export const DEFAULT_PALETTE: ScenePalette = {
  hands: '#d7dde7',
  editor: { thr: '#4ade80', cat: '#ef5350', carryVia: '#ffb300', emptyVia: '#90a4ae' },
  handPaths: ['#0fd6b0', '#ff2ec4'],
}
// Draggable control points must not read as juggling balls (same size, solid,
// shaded spheres). They're rendered smaller, translucent, and depth-flat with
// a stark opaque rim (drawn as an enlarged back-face shell) so they look like
// editor gizmos hovering over the scene, not props.
const EDITOR_HANDLE_RADIUS_CM = 2.0
const EDITOR_HANDLE_RIM_CM = 2.8
const EDITOR_HANDLE_SEL_SCALE = 1.5

// A yellow caution triangle with a "!" drawn on a canvas, used as the warning
// markers' sprite map. Canvas-drawn (not an imported asset) so animator-three
// pulls in no binary assets and the glyph stays crisp at the sprite's size.
function makeWarningTexture(): THREE.CanvasTexture {
  const S = 128
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = S
  const ctx = canvas.getContext('2d')!
  const m = 10
  ctx.beginPath()
  ctx.moveTo(S / 2, m)
  ctx.lineTo(S - m, S - m)
  ctx.lineTo(m, S - m)
  ctx.closePath()
  ctx.fillStyle = '#f5b301'
  ctx.fill()
  ctx.lineJoin = 'round'
  ctx.lineWidth = 8
  ctx.strokeStyle = '#7a4f00'
  ctx.stroke()
  ctx.fillStyle = '#3a2500'
  ctx.font = `bold ${S * 0.5}px sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('!', S / 2, S * 0.62)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

// A single axis-label glyph (e.g. 'X') drawn on a canvas, as a billboarded
// sprite for the debug coordinate gizmo. Canvas-drawn like makeWarningTexture
// so animator-three stays asset-free; colored to match its AxesHelper axis.
function makeAxisLabel(text: string, color: string): THREE.Sprite {
  const S = 64
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = S
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = color
  ctx.font = `bold ${S * 0.72}px sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, S / 2, S * 0.56)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }),
  )
  sprite.scale.set(18, 18, 1)
  return sprite
}

// The trim a prop's parts are drawn in when they are not its color (a club's
// knob, collar and top), as on most clubs sold.
const PROP_TRIM_COLOR = '#f2f2ee'
// A prop's materials: its color (PROP_COLOR) and the trim (PROP_TRIM).
const propMaterials = (mesh: THREE.Mesh) => mesh.material as THREE.MeshStandardMaterial[]
// A prop's mesh, drawn whole in its color unless its geometry marks parts as trim.
const propGeometry = (type: PropType) => {
  const geo = PROPS[type].geometry()
  if (!geo.groups.length) geo.addGroup(0, Infinity, PROP_COLOR)
  return geo
}

// A ring gripped from the side turns the hand from palm up to palm in, thumb
// up: the inverted hand style's turn (animator-core's HAND_POSES).
const SIDE_GRIP_TWIST = HAND_POSES.inverted.twist
// A handle turns it about half as far, the palm inward with the thumb on top.
const HANDLE_TWIST = 0.11
// ... and is gripped until just before the throw, where a ball lies in an opening hand.
const HANDLE_GRIP_EDGE = 0.12
/** The time (s) in which a hand goes most of the way to a new hold on a prop. */
const GRIP_EASE = 0.03
const band = new THREE.Vector3()
/**
 * How far a hand gripping a band from the side turns thumb up, 0 to 1, for a
 * prop posed `q`: the band runs along the prop's x at the grip, and fingers
 * close round it palm up where it runs across (a ring lying flat, or facing
 * forward) and thumb up where it runs upright (a ring on its edge).
 */
const sideGrip = (q: THREE.Quaternion) =>
  Math.asin(Math.min(1, Math.abs(band.set(1, 0, 0).applyQuaternion(q).z))) / (Math.PI / 2)

/**
 * The sim's beats per second at the tempo, which is in the pattern's beats:
 * a polyrhythm's sim runs on a finer grid, unit beats to one.
 */
const simTempo = (sim: Sim, tempo: number) => tempo * (sim.unit ?? 1)

/**
 * A WebGL renderer, retrying with simpler context attributes when the
 * browser refuses the preferred ones (Firefox, notably on Android, can fail
 * to create a context with antialiasing or a preserved drawing buffer).
 * Throws the last error when no context can be had at all.
 */
function createRenderer(): THREE.WebGLRenderer {
  const attempts: THREE.WebGLRendererParameters[] = [
    { antialias: true, alpha: true, preserveDrawingBuffer: true },
    { antialias: false, alpha: true, preserveDrawingBuffer: true },
    { antialias: false, alpha: true },
  ]
  let last: unknown
  for (const params of attempts) {
    try {
      return new THREE.WebGLRenderer(params)
    } catch (e) {
      last = e
    }
  }
  throw last
}

/**
 * Builds the three.js scene, figure, camera controls and render loop for a
 * pattern animator, mounted into `el`. The imperative scene bookkeeping is
 * closured local state owned by this instance, so no React refs are needed.
 */
export function mount(el: HTMLElement, initialOpts: MountOpts): AnimatorThreeHandle {
  const renderer = createRenderer()
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  el.appendChild(renderer.domElement)
  renderer.domElement.style.touchAction = 'none'
  renderer.domElement.style.cursor = 'grab'
  // resize() sizes the drawing buffer in device pixels and leaves the CSS
  // size alone (setSize's updateStyle = false), so the canvas has to be
  // told to fill its box here. Without it, a screen with a pixel ratio
  // above 1 lays the canvas out at the buffer's size, overflowing the box
  // and covering whatever comes after the animator on the page.
  renderer.domElement.style.display = 'block'
  renderer.domElement.style.width = '100%'
  renderer.domElement.style.height = '100%'

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(45, 1, 1, 6000)
  camera.up.set(0, 0, 1)

  // Lit so a prop shows its palette color (the color the rest of the app
  // uses for its orbit) on the side facing the viewer: sky light from above
  // with a darker bounce from the floor, and the key light from in front
  // (the audience side, +y), above and to the right. A key light from
  // behind left everything the camera sees in shade.
  const sky = new THREE.HemisphereLight(0xffffff, 0x777777, 1.6)
  sky.position.set(0, 0, 1)
  scene.add(sky)
  const dirLight = new THREE.DirectionalLight(0xffffff, 1.4)
  dirLight.position.set(150, 260, 320)
  scene.add(dirLight)

  // Debug: a scene-origin coordinate-axes gizmo (x=red lateral, y=green depth
  // toward the viewer, z=blue up) with X/Y/Z tip labels, shown only while
  // opts.debug is set. tick() re-reads opts.debug for the group's visibility.
  const axes = new THREE.Group()
  const axesHelper = new THREE.AxesHelper(120)
  axes.add(axesHelper)
  for (const [text, color, pos] of [
    ['X', '#ff6b6b', [132, 0, 0]],
    ['Y', '#51cf66', [0, 132, 0]],
    ['Z', '#4dabf7', [0, 0, 132]],
  ] as [string, string, [number, number, number]][]) {
    const sprite = makeAxisLabel(text, color)
    sprite.position.set(...pos)
    axes.add(sprite)
  }
  axes.visible = initialOpts.debug
  scene.add(axes)
  // The rigged figure, drawn once it has loaded; until then only the hand pads are.
  let figure: RiggedModel | null = null
  let figureOpacity = 1
  let disposed = false
  if (initialOpts.figureUrl)
    loadRiggedModel(initialOpts.figureUrl).then(
      (f) => {
        if (disposed) return f.dispose()
        figure = f
        scene.add(f.group)
        opts.onFigureReady?.(true)
      },
      (e) => {
        if (!disposed) opts.onFigureReady?.(false)
        console.warn('animator: figure not loaded, drawing the hand pads only', e)
      },
    )

  const handMat = new THREE.MeshStandardMaterial({
    color: initialOpts.palette.hands,
    roughness: 0.55,
  })
  const hands = [0, 1].map(() => {
    // Hand and held ball share the exact same tracked center during carry
    // (hand===prop invariant), so the hand mesh must stay fully inside the
    // ball's silhouette (scaled radius < ball's 4.2cm, SphereGeometry(4.2,..)
    // in setSim below) or its wider equator shows through as a visible ring
    // around the ball. Fully hidden while holding, still a visible stylized
    // pad during the empty-hand return path.
    const m = new THREE.Mesh(new THREE.SphereGeometry(4.0, 12, 10), handMat)
    m.scale.set(0.85, 0.85, 0.5)
    scene.add(m)
    return m
  })

  const T: ThreeState = { renderer, scene, camera, hands, balls: [], traces: [] }

  // The selected prop's path over the whole loop (opts.selectedProp), drawn
  // over everything as the traces are; rebuilt by syncSelection.
  const selectedPathMat = new LineMaterial({
    color: 0xffffff,
    linewidth: SELECTED_PATH_WIDTH_PX,
    depthTest: false,
    // drawn with the (transparent) traces, so its renderOrder puts it over them
    transparent: true,
  })
  let selectedPath: Line2 | null = null
  // what the path was built for, so a frame that changes neither keeps it
  let selectedPathKey: { sim: Sim; id: number; span: string } | null = null

  const resize = () => {
    const w = el.clientWidth
    const h = el.clientHeight
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    // Line2's pixel-space linewidth needs the viewport size to project; keep
    // every live trace material in sync on canvas resizes.
    for (const tr of T.traces) tr.line.material.resolution.set(w, h)
    selectedPathMat.resolution.set(w, h)
  }
  const ro = new ResizeObserver(resize)
  ro.observe(el)
  resize()

  // ── mutable state this instance owns for its lifetime ──
  let sim: Sim | null = null
  let opts: MountOpts = initialOpts
  const applyBackground = () => {
    T.scene.background = opts.overlay ? null : new THREE.Color(opts.background)
  }
  applyBackground()
  // Per-ball resolved appearance (shape/color/spin), parallel to T.balls;
  // recomputed on setSim and whenever the PropStyle changes.
  let propResolved: ResolvedProp[] = []
  // Each prop's looks through opts.acts, and the act last shown (none before the first frame of a run).
  let looks: Look[][] | null = null
  let shownAct = -1
  let wasLeaving = false
  const syncLooks = () => {
    const { acts } = opts
    looks =
      sim && acts?.length
        ? sim.balls.map((b, i) => looksOf(acts, b, sim!.ballSegs[i], sim!.loop))
        : null
    shownAct = -1
  }
  // How a hand holds a prop (PropKind.hold), and which prop each flight is,
  // so an empty hand can turn from the one it threw to the one it catches.
  const holdOf = (id: number) => (propResolved[id] ? PROPS[propResolved[id].type].hold : undefined)
  const flightProps = new WeakMap<Sim, Map<Segment, number>>()
  const propOf = (f: Segment | undefined) => {
    if (!f || !sim) return undefined
    let owners = flightProps.get(sim)
    if (!owners) {
      owners = new Map(sim.ballSegs.flatMap((segs, id) => segs.map((g) => [g, id] as const)))
      flightProps.set(sim, owners)
    }
    return owners.get(f)
  }
  // How far the hand turns thumb up to throw or catch a flight's prop, by
  // the prop's pose as this hand releases it.
  const sideOf = (f: Segment | undefined, hand: 0 | 1) => {
    const id = propOf(f)
    if (id === undefined || holdOf(id) !== 'side') return 0
    const { motion } = propResolved[id]
    const release =
      motion && thrownSpin(motion, f?.kind === 'flight' ? f : undefined).hands[hand].release
    return release ? sideGrip(new THREE.Quaternion(...release)) : 1
  }
  // How much further off the palm a gripped prop is held by its other end than by
  // its handle: a club's body is thicker.
  const girthOf = ({ kind }: PropMotion, end: 0 | 1) =>
    end && kind.otherEnd
      ? kind.surface(new THREE.Vector3()) - kind.surface(new THREE.Vector3(...kind.otherEnd))
      : 0
  // The way a gripped prop reaches from the hand as its flight starts (0) or ends (1), and
  // its girth there, or null for a prop without one.
  const handleOf = (f: FlightSeg | undefined, end: 0 | 1) => {
    const id = propOf(f)
    const motion = id !== undefined && holdOf(id) === 'grip' && propResolved[id].motion
    if (!motion) return null
    const by = heldEnd(motion, f!, end)
    return {
      dir: reachDir(flightPose(motion, f!, end, new THREE.Quaternion()), by),
      girth: girthOf(motion, by),
    }
  }

  /** The sim's beats per second at beat `t`: an entry can have a tempo of its own. */
  const tempoAt = (s: Sim, t: number) => simTempo(s, t < 0 && s.tempoAt ? s.tempoAt(t) : opts.tempo)

  // Shows opts.selectedProp: its path drawn in its color, the other props and
  // their traces faded, or every prop as it is with none selected. Called
  // whenever the sim, the selection or the props' colors change.
  const syncSelection = () => {
    const s = sim
    const id = opts.selectedProp ?? null
    const on = s !== null && id !== null && id >= 0 && id < T.balls.length
    T.balls.forEach((mesh, i) => {
      const faded = on && i !== id
      for (const m of propMaterials(mesh)) {
        m.transparent = faded
        m.opacity = faded ? UNSELECTED_OPACITY : 1
        m.depthWrite = !faded
        m.needsUpdate = true
      }
      T.traces[i].line.material.opacity = faded ? UNSELECTED_OPACITY : 0.97
    })
    if (!on) {
      if (selectedPath) selectedPath.visible = false
      return
    }
    selectedPathMat.color.set(propResolved[id]?.color ?? '#ffffff')
    const spanKey = JSON.stringify(opts.selectedSpan ?? null)
    if (
      selectedPath &&
      selectedPathKey?.sim === s &&
      selectedPathKey.id === id &&
      selectedPathKey.span === spanKey
    ) {
      selectedPath.visible = true
      return
    }
    if (selectedPath) {
      scene.remove(selectedPath)
      selectedPath.geometry.dispose()
    }
    const beatDur = 1 / simTempo(s, opts.tempo)
    // the whole loop, or the stretch asked for (opts.selectedSpan)
    const [start, len] = opts.selectedSpan
      ? [opts.selectedSpan[0], Math.max(opts.selectedSpan[1] - opts.selectedSpan[0], 1e-6)]
      : [s.loop.start, s.loop.len]
    const n = Math.min(TRACE_CAP, Math.max(2, Math.ceil(len / SELECTED_PATH_STEP_BEATS)))
    const pts: number[] = []
    for (let i = 0; i <= n; i++)
      pts.push(...sampleTrack(s.ballSegs[id], start + (len * i) / n, beatDur))
    const geo = new LineGeometry()
    geo.setPositions(pts)
    selectedPath = new Line2(geo, selectedPathMat)
    // over the traces (10), which share its way in a pattern like 3 and would tint it
    selectedPath.renderOrder = 11
    selectedPath.frustumCulled = false
    scene.add(selectedPath)
    selectedPathKey = { sim: s, id, span: spanKey }
  }

  // The prop drawn nearest a point of the canvas (client pixels), within PICK_RADIUS_PX.
  const propNear = (clientX: number, clientY: number): number | null => {
    if (!sim || !opts.layers.props) return null
    const rect = renderer.domElement.getBoundingClientRect()
    const v = new THREE.Vector3()
    let best: number | null = null
    let bestD = PICK_RADIUS_PX
    T.balls.forEach((mesh, i) => {
      v.copy(mesh.position).project(camera)
      if (v.z > 1) return // behind the camera
      const x = rect.left + ((v.x + 1) / 2) * rect.width
      const y = rect.top + ((1 - v.y) / 2) * rect.height
      const d = Math.hypot(x - clientX, y - clientY)
      if (d < bestD) {
        bestD = d
        best = i
      }
    })
    return best
  }

  // ── choreography-editor overlay (setEditor) ──
  // Handles share one geometry + per-kind materials; path lines share
  // per-hand holding/empty materials -- only the per-line BufferGeometries
  // are rebuilt on updates (every drag frame), everything else lives for the
  // mount's lifetime and is disposed once in dispose().
  let editorState: EditorState | null = null
  const editorGroup = new THREE.Group()
  scene.add(editorGroup)
  const handleGeo = new THREE.SphereGeometry(EDITOR_HANDLE_RADIUS_CM, 14, 10)
  const handleRimGeo = new THREE.SphereGeometry(EDITOR_HANDLE_RIM_CM, 16, 12)
  // Translucent, depth-flat cores so control points read as editor gizmos
  // over the scene, not solid props (depthWrite off keeps overlapping handles
  // from punching holes in each other).
  const handleMats = Object.fromEntries(
    (Object.keys(initialOpts.palette.editor) as EditorPointKind[]).map((k) => [
      k,
      new THREE.MeshBasicMaterial({
        color: initialOpts.palette.editor[k],
        transparent: true,
        opacity: 0.5,
        depthTest: false,
        depthWrite: false,
      }),
    ]),
  ) as Record<EditorPointKind, THREE.MeshBasicMaterial>
  // Shared stark rim: an enlarged back-face shell drawn behind the core, so a
  // hard contrasting ring shows around every handle. Its color tracks the
  // page theme (set here and on every setOpts).
  const rimColor = (dark: boolean) => (dark ? 0xf8fafc : 0x0b0e14)
  const handleRimMat = new THREE.MeshBasicMaterial({
    color: rimColor(initialOpts.dark),
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
  })
  const pathMats = initialOpts.palette.handPaths.map((color) =>
    [0.95, 0.35].map(
      (opacity) =>
        new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false }),
    ),
  )
  // Dots along the hand paths at even steps of time, so their spacing shows
  // the hand's speed: far apart where it is fast, bunched where it is slow.
  const tickMats = initialOpts.palette.handPaths.map(
    (color) =>
      new THREE.PointsMaterial({
        color,
        size: 4,
        sizeAttenuation: false,
        transparent: true,
        opacity: 0.9,
        depthTest: false,
      }),
  )
  const handleMeshes = new Map<string, THREE.Mesh>()
  let pathLines: (THREE.Line | THREE.Points)[] = []
  // The hand paths' samples, to find the spot under the pointer: a click
  // there adds a point (EditorState.onAddPoint), shown first as a ghost.
  let pathSamples: { hand: 0 | 1; beat: number; part: ViaPart; pts: Float32Array }[] = []
  const ghostMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.55,
    depthTest: false,
    depthWrite: false,
  })
  const ghost = new THREE.Mesh(handleGeo, ghostMat)
  ghost.renderOrder = 12
  ghost.visible = false
  editorGroup.add(ghost)
  const raycaster = new THREE.Raycaster()
  let drag: {
    id: string
    mesh: THREE.Mesh
    plane: THREE.Plane
    pointerId: number
    /** Where the point was when the drag began. */
    from: THREE.Vector3
  } | null = null

  // ── warning markers: billboarded caution icons pinned at violation spots ──
  const warnGroup = new THREE.Group()
  scene.add(warnGroup)
  const warnTexture = makeWarningTexture()
  const warnMat = new THREE.SpriteMaterial({
    map: warnTexture,
    depthTest: false,
    transparent: true,
  })
  let warnSprites: THREE.Sprite[] = []
  const clearWarnMarkers = () => {
    for (const s of warnSprites) warnGroup.remove(s)
    warnSprites = []
  }

  // ── carry debug overlay (opts.debug) ──
  // Draws the exact Bezier control polygon carryEval samples for each dwell
  // carry -- so a handle 2.5-3x its chord (the low-tempo carry-bump overshoot
  // curve.ts' chord-aware ceiling prevents) is visible directly. Per carry: the chord (faint
  // grey), the clamped handles p0->c0 / p3->c1 (cyan) with amber control-point
  // markers, the reach-damped-away tail c0->c0Raw (faint cyan), and pink
  // velocity arrows for the catch/throw flight velocities. Rebuilt on setSim
  // while debug is on, and on its rising edge; static line/mesh objects, not per-frame work.
  // Like the editor paths, the tangents shown use the tempo at rebuild time.
  const debugGroup = new THREE.Group()
  scene.add(debugGroup)
  const dbgChordMat = new THREE.LineBasicMaterial({
    color: 0x8a94a6,
    transparent: true,
    opacity: 0.5,
    depthTest: false,
  })
  const dbgHandleMat = new THREE.LineBasicMaterial({ color: 0x00e5ff, depthTest: false })
  const dbgRawMat = new THREE.LineBasicMaterial({
    color: 0x00e5ff,
    transparent: true,
    opacity: 0.3,
    depthTest: false,
  })
  const dbgCpGeo = new THREE.SphereGeometry(1.6, 12, 8)
  const dbgCpMat = new THREE.MeshBasicMaterial({ color: 0xffd54f, depthTest: false })
  let debugWasOn = initialOpts.debug
  const clearDebugOverlay = () => {
    for (const o of debugGroup.children.slice()) {
      debugGroup.remove(o)
      if (o instanceof THREE.ArrowHelper) o.dispose()
      else (o as THREE.LineSegments | THREE.Mesh).geometry.dispose()
    }
  }
  const rebuildDebugOverlay = () => {
    clearDebugOverlay()
    const s = sim
    // Off, nobody sees it: switching it on builds it (tick).
    if (!s || !opts.debug) return
    const beatDur = 1 / simTempo(s, opts.tempo)
    const chord: number[] = []
    const handleSeg: number[] = []
    const rawSeg: number[] = []
    const addVelArrow = (origin: Vec3, vel: Vec3) => {
      const v = new THREE.Vector3(vel[0], vel[1], vel[2])
      const mag = v.length()
      if (mag < 1e-6) return
      const len = Math.min(80, Math.max(6, mag * 0.12))
      const head = Math.min(len * 0.35, 8)
      const arrow = new THREE.ArrowHelper(
        v.normalize(),
        new THREE.Vector3(origin[0], origin[1], origin[2]),
        len,
        0xff4081,
        head,
        head * 0.6,
      )
      arrow.renderOrder = 12
      ;(arrow.line.material as THREE.LineBasicMaterial).depthTest = false
      ;(arrow.cone.material as THREE.MeshBasicMaterial).depthTest = false
      debugGroup.add(arrow)
    }
    for (const hand of [0, 1] as const) {
      for (const seg of s.handSegs[hand]) {
        // Only velocity-matched dwell carries sample via the Bezier polygon;
        // empty-hand carries use crEval, so their handles would be fictional.
        if (seg.kind !== 'carry' || (!seg.flightIn && !seg.flightOut)) continue
        if (seg.t0 < s.loop.start - 1e-9 || seg.t0 >= s.loop.start + s.loop.len - 1e-9) continue
        const dbg = carryDebug(seg, beatDur)
        if (dbg.handles.length === 0) continue
        for (const h of dbg.handles) {
          chord.push(...h.p0, ...h.p3)
          handleSeg.push(...h.p0, ...h.c0, ...h.p3, ...h.c1)
          rawSeg.push(...h.c0, ...h.c0Raw, ...h.c1, ...h.c1Raw)
          for (const cp of [h.c0, h.c1]) {
            const m = new THREE.Mesh(dbgCpGeo, dbgCpMat)
            m.position.set(cp[0], cp[1], cp[2])
            m.renderOrder = 11
            m.frustumCulled = false
            debugGroup.add(m)
          }
        }
        if (dbg.catchVel) addVelArrow(dbg.handles[0].p0, dbg.catchVel)
        if (dbg.throwVel) addVelArrow(dbg.handles[dbg.handles.length - 1].p3, dbg.throwVel)
      }
    }
    const addSegments = (flat: number[], mat: THREE.LineBasicMaterial) => {
      if (flat.length === 0) return
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(flat), 3))
      const ls = new THREE.LineSegments(g, mat)
      ls.renderOrder = 10
      ls.frustumCulled = false
      debugGroup.add(ls)
    }
    addSegments(chord, dbgChordMat)
    addSegments(rawSeg, dbgRawMat)
    addSegments(handleSeg, dbgHandleMat)
  }

  const clearHandles = () => {
    for (const m of handleMeshes.values()) editorGroup.remove(m)
    handleMeshes.clear()
  }
  const clearPaths = () => {
    pathSamples = []
    ghost.visible = false
    for (const l of pathLines) {
      editorGroup.remove(l)
      l.geometry.dispose()
    }
    pathLines = []
  }
  // Redraws the hand-path curves from the current sim's handSegs: solid
  // while holding a prop (dwell carry), faint for the empty-hand return.
  // Static line objects, not per-frame work -- rebuilt only via setSim/
  // setEditor. Samples with the tempo current at rebuild time; like the
  // build-time warnings (PatternAnimator), the velocity-matched tangents
  // shown lag a live tempo scrub until the next rebuild.
  const rebuildPaths = () => {
    clearPaths()
    const s = sim
    if (!editorState || !s) return
    const beatDur = 1 / simTempo(s, opts.tempo)
    const windowBeats = Math.min(editorState.windowBeats ?? s.loop.len, s.loop.len)
    const tickStep = TICK_BEATS * (s.unit ?? 1)
    for (const hand of [0, 1] as const) {
      for (const seg of s.handSegs[hand]) {
        if (seg.t0 < s.loop.start - 1e-9 || seg.t0 >= s.loop.start + windowBeats - 1e-9) continue
        const holding = seg.kind === 'carry' && (seg.props?.length ?? 0) > 0
        const nPts = Math.min(120, Math.max(12, Math.ceil((seg.t1 - seg.t0) / 0.01)))
        const arr = new Float32Array((nPts + 1) * 3)
        for (let i = 0; i <= nPts; i++) {
          const p = sampleSeg(seg, seg.t0 + ((seg.t1 - seg.t0) * i) / nPts, beatDur)
          arr.set(p, i * 3)
        }
        const geo = new THREE.BufferGeometry()
        geo.setAttribute('position', new THREE.BufferAttribute(arr, 3))
        // a holding stretch ends with its event's throw, an empty one starts with it
        pathSamples.push({
          hand,
          beat: holding ? seg.t1 : seg.t0,
          part: holding ? 'carryVia' : 'emptyVia',
          pts: arr,
        })
        const line = new THREE.Line(geo, pathMats[hand][holding ? 0 : 1])
        line.renderOrder = 9
        line.frustumCulled = false
        editorGroup.add(line)
        pathLines.push(line)
        // on the sim's beats' own grid, so the dots of one segment go on into the next
        const ticks: number[] = []
        for (let k = Math.ceil(seg.t0 / tickStep); k * tickStep < seg.t1 - 1e-9; k++)
          ticks.push(...sampleSeg(seg, k * tickStep, beatDur))
        if (ticks.length) {
          const tickGeo = new THREE.BufferGeometry()
          tickGeo.setAttribute('position', new THREE.Float32BufferAttribute(ticks, 3))
          const dots = new THREE.Points(tickGeo, tickMats[hand])
          dots.renderOrder = 9
          dots.frustumCulled = false
          editorGroup.add(dots)
          pathLines.push(dots)
        }
      }
    }
  }
  const ndcFromEvent = (e: PointerEvent) => {
    const rect = domEl.getBoundingClientRect()
    return new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    )
  }
  // The spot of a hand path within PATH_PICK_PX of the pointer, nearest
  // first, where the host can add a point; null where none is near.
  const pathSpotAt = (e: PointerEvent): EditorPathSpot | null => {
    if (!editorState?.onAddPoint || pathSamples.length === 0) return null
    const rect = domEl.getBoundingClientRect()
    const v = new THREE.Vector3()
    let best: EditorPathSpot | null = null
    let bestD = PATH_PICK_PX
    for (const s of pathSamples) {
      for (let i = 0; i < s.pts.length; i += 3) {
        v.set(s.pts[i], s.pts[i + 1], s.pts[i + 2]).project(camera)
        const x = ((v.x + 1) / 2) * rect.width + rect.left
        const y = ((1 - v.y) / 2) * rect.height + rect.top
        const d = Math.hypot(x - e.clientX, y - e.clientY)
        if (d < bestD) {
          bestD = d
          best = {
            hand: s.hand,
            beat: s.beat,
            part: s.part,
            pos: [s.pts[i], s.pts[i + 1], s.pts[i + 2]],
            // the samples are even in time over the way
            t: i / (s.pts.length - 3),
          }
        }
      }
    }
    return best
  }
  // ── the editor's grid (EditorState.grid) ──
  // Lines every `grid` cm in the plane points are dragged in, the one facing
  // the camera most nearly (from the front: across and up; from the side:
  // depth and up; from above or below: across and depth), through the
  // selected point. Drags and added points snap to it.
  const gridMat = new THREE.LineBasicMaterial({
    color: rimColor(initialOpts.dark),
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
  })
  let gridLines: THREE.LineSegments | null = null
  let gridKey = ''
  // what the grid covers, in cm: across, depth, up
  const GRID_EXTENT: [number, number][] = [
    [-100, 100],
    [-60, 60],
    [20, 240],
  ]
  const facingAxis = (): 0 | 1 | 2 => {
    const f = [
      Math.abs(Math.sin(cam.phi) * Math.cos(cam.theta)),
      Math.abs(Math.sin(cam.phi) * Math.sin(cam.theta)),
      Math.abs(Math.cos(cam.phi)),
    ]
    return f[0] >= f[1] && f[0] >= f[2] ? 0 : f[1] >= f[2] ? 1 : 2
  }
  const syncGrid = () => {
    const g = editorState?.grid ?? 0
    const axis = facingAxis()
    const sel = editorState?.selectedId ? handleMeshes.get(editorState.selectedId) : undefined
    const at = sel ? Math.round(sel.position.getComponent(axis)) : 0
    const key = editorState && g > 0 ? `${g}|${axis}|${at}` : ''
    if (key === gridKey) return
    gridKey = key
    if (gridLines) {
      editorGroup.remove(gridLines)
      gridLines.geometry.dispose()
      gridLines = null
    }
    if (!key) return
    const [u, v] = ([0, 1, 2] as const).filter((a) => a !== axis)
    const pts: number[] = []
    const point = (a: number, b: number) => {
      const p = [0, 0, 0]
      p[axis] = at
      p[u] = a
      p[v] = b
      pts.push(...p)
    }
    const [[u0, u1], [v0, v1]] = [GRID_EXTENT[u], GRID_EXTENT[v]]
    for (let a = Math.ceil(u0 / g) * g; a <= u1; a += g) {
      point(a, v0)
      point(a, v1)
    }
    for (let b = Math.ceil(v0 / g) * g; b <= v1; b += g) {
      point(u0, b)
      point(u1, b)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts), 3))
    gridLines = new THREE.LineSegments(geo, gridMat)
    gridLines.renderOrder = 8
    gridLines.frustumCulled = false
    editorGroup.add(gridLines)
  }
  /**
   * `p` on the grid, in the two axes of the plane facing `normal`, and in
   * the third where it was (`from`), as the plane is seldom quite square to it.
   */
  const snapToGrid = (p: THREE.Vector3, normal: THREE.Vector3, from: THREE.Vector3) => {
    const g = editorState?.grid ?? 0
    if (!(g > 0)) return
    const n = [Math.abs(normal.x), Math.abs(normal.y), Math.abs(normal.z)]
    const axis = n[0] >= n[1] && n[0] >= n[2] ? 0 : n[1] >= n[2] ? 1 : 2
    for (const k of [0, 1, 2])
      p.setComponent(k, k === axis ? from.getComponent(k) : Math.round(p.getComponent(k) / g) * g)
  }
  const showGhost = (spot: EditorPathSpot | null) => {
    ghost.visible = spot !== null
    if (spot) ghost.position.set(spot.pos[0], spot.pos[1], spot.pos[2])
  }
  const pickHandle = (e: PointerEvent): THREE.Mesh | null => {
    if (!editorState || handleMeshes.size === 0) return null
    raycaster.setFromCamera(ndcFromEvent(e), camera)
    const hit = raycaster.intersectObjects([...handleMeshes.values()], false)[0]
    return (hit?.object as THREE.Mesh | undefined) ?? null
  }
  // The clock counts beats into the loop, not seconds, so a tempo change
  // only changes how fast it runs from here on: counted in seconds, the same
  // time at a new tempo is a different beat, and the pattern jumped there.
  // How far each palm has moved to rest on its prop, and the beat that was at.
  const palmShift: [number, number] = [0, 0]
  let posedAt: number | null = null
  // `lap` is which time round the loop it is on, before the first and after.
  const clock = {
    beats: 0,
    lap: 0,
    last: null as number | null,
    prevTB: null as number | null,
  }
  /** Moves the clock to so many beats into the lap it is on, or on into another. */
  const setBeats = (beats: number, { loop }: Sim) => {
    clock.lap += Math.floor(beats / loop.len)
    clock.beats = mod(beats, loop.len)
  }
  // A start being played, until it runs into the loop and the clock takes over.
  let start: { clock: StartClock; waiting: WaitingProp[] } | null = null
  // Told when it changes, and off when the start goes away with its scene.
  let wasResting = false
  const reportRest = (resting: boolean) => {
    if (resting === wasResting) return
    wasResting = resting
    opts.onStartRest?.(resting)
  }
  const mod = (x: number, m: number) => ((x % m) + m) % m
  // Tracks the traces layer's own on/off edge, separate from the loop-wrap
  // reset below: recording is gated on `opts.layers.traces` (tick() only
  // appends points while it's on), so toggling it off then back on used to
  // reconnect the last pre-toggle point straight to the first post-toggle
  // one -- a long spurious chord across whatever the pattern did while
  // hidden. Both cases clear the same way, just on different triggers.
  let tracesWasOn = initialOpts.layers.traces
  // Default view: dead-on frontal (theta +pi/2 = in front of the juggler,
  // phi just above horizontal) so the juggling plane -- orbits, carries,
  // flight parabolas -- is parallel to the screen instead of foreshortened.
  const HIPS_Z = 75
  const HOME = { theta: Math.PI / 2, phi: 1.53, radius: 340, panZ: 112 }
  // Fixed viewpoints for setCameraView (theta azimuth, phi polar from +z-up;
  // pan is the look target). 'front' is handled by frameCamera (fit-to-sim);
  // these three are unfitted so they read the same across patterns:
  //  bird  -- high above, looking down at the juggling plane;
  //  frog  -- below the floor, looking up through the pattern;
  //  pov   -- near the juggler's head (behind the plane), looking up at the apex;
  //  side  -- from the juggler's right, level, so a drag in the editor moves a
  //           point forward and back, which the front view can't.
  const VIEW_PRESETS: Record<
    'side' | 'bird' | 'frog' | 'pov',
    { theta: number; phi: number; radius: number; pan: [number, number, number] }
  > = {
    side: { theta: 0, phi: 1.53, radius: 340, pan: [0, -10, 112] },
    bird: { theta: Math.PI / 2, phi: 0.32, radius: 430, pan: [0, 0, 110] },
    frog: { theta: Math.PI / 2, phi: 2.78, radius: 380, pan: [0, 0, 120] },
    pov: { theta: -Math.PI / 2, phi: 2.55, radius: 135, pan: [0, 0, 250] },
  }
  const cam: CamState = {
    theta: HOME.theta,
    phi: HOME.phi,
    radius: HOME.radius,
    thetaT: HOME.theta,
    phiT: HOME.phi,
    radiusT: HOME.radius,
    pan: new THREE.Vector3(0, 0, HOME.panZ),
    panT: new THREE.Vector3(0, 0, HOME.panZ),
  }

  // ── damped orbit / pan / pinch controls ──
  const domEl = renderer.domElement
  const pointers = new Map<number, { x: number; y: number; button: number; shift: boolean }>()
  // the press that is still a click: one pointer, not yet moved past CLICK_SLOP_PX
  let press: { id: number; x: number; y: number } | null = null
  let pinchDist = 0
  const camBasis = () => {
    const c = cam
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
    // A control-point drag owns the interaction: don't let extra pointers
    // start orbiting/pinching mid-drag, and claim the handle before the
    // camera sees the pointer at all.
    if (drag) return
    if (editorState && e.button === 0 && pointers.size === 0 && !e.shiftKey) {
      const mesh = pickHandle(e)
      if (mesh) {
        domEl.setPointerCapture(e.pointerId)
        const normal = camera.getWorldDirection(new THREE.Vector3())
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, mesh.position)
        drag = {
          id: mesh.userData.id as string,
          mesh,
          plane,
          pointerId: e.pointerId,
          from: mesh.position.clone(),
        }
        domEl.style.cursor = 'move'
        // no-op move doubles as a selection signal for the host's editor UI
        const p = mesh.position
        editorState.onMove(drag.id, [p.x, p.y, p.z])
        return
      }
    }
    domEl.setPointerCapture(e.pointerId)
    // a lone primary press may be a click on a prop, until it moves
    press =
      pointers.size === 0 && e.button === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button, shift: e.shiftKey })
    if (pointers.size === 2) {
      const [p, q] = [...pointers.values()]
      pinchDist = Math.hypot(p.x - q.x, p.y - q.y)
    }
    domEl.style.cursor = 'grabbing'
  }
  const move = (e: PointerEvent) => {
    if (drag && e.pointerId === drag.pointerId) {
      raycaster.setFromCamera(ndcFromEvent(e), camera)
      const hit = new THREE.Vector3()
      // drag in the camera-parallel plane through the point's grab position
      // (three.js DragControls-style); from the frontal home view that is
      // the x/z juggling plane
      if (raycaster.ray.intersectPlane(drag.plane, hit)) {
        snapToGrid(hit, drag.plane.normal, drag.from)
        drag.mesh.position.copy(hit)
        editorState?.onMove(drag.id, [hit.x, hit.y, hit.z])
      }
      return
    }
    const p = pointers.get(e.pointerId)
    if (!p) {
      if (pointers.size === 0 && !drag) {
        const handle = editorState ? pickHandle(e) : null
        // off a handle, a spot on a hand path offers a new point there
        const spot = handle ? null : pathSpotAt(e)
        showGhost(spot)
        const pointing = handle || (opts.onPickProp && propNear(e.clientX, e.clientY) !== null)
        domEl.style.cursor = spot ? 'copy' : pointing ? 'pointer' : 'grab'
      }
      return
    }
    if (
      press &&
      (pointers.size > 1 || Math.hypot(e.clientX - press.x, e.clientY - press.y) > CLICK_SLOP_PX)
    )
      press = null
    const dx = e.clientX - p.x
    const dy = e.clientY - p.y
    const c = cam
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
    if (drag && e.pointerId === drag.pointerId) {
      drag = null
      domEl.style.cursor = 'grab'
      return
    }
    pointers.delete(e.pointerId)
    if (pointers.size < 2) pinchDist = 0
    if (pointers.size === 0) domEl.style.cursor = 'grab'
    const click = press?.id === e.pointerId && e.type === 'pointerup'
    press = null
    if (!click) return
    // a click on a hand path adds a point there; elsewhere it picks a prop
    const spot = pathSpotAt(e)
    if (spot) {
      showGhost(null)
      editorState?.onAddPoint?.(spot)
    } else opts.onPickProp?.(propNear(e.clientX, e.clientY))
  }
  const wheel = (e: WheelEvent) => {
    e.preventDefault()
    cam.radiusT = Math.min(2000, Math.max(70, cam.radiusT * Math.exp(e.deltaY * 0.0011)))
  }
  /** How far (cm) the longest prop reaches from the point it is held at. */
  const propReach = () =>
    Math.max(
      0,
      ...T.balls.map(({ geometry }) => {
        if (!geometry.boundingSphere) geometry.computeBoundingSphere()
        const { center, radius } = geometry.boundingSphere!
        return center.length() + radius
      }),
    )
  /** How far to the side, 0 to 1, the props reach from the hand as they are thrown (a flat front, all the way). */
  const sideways = () =>
    Math.max(
      0,
      ...propResolved.map(({ motion }) =>
        motion?.kind.otherEnd
          ? Math.abs(
              new THREE.Vector3(...motion.kind.otherEnd)
                .normalize()
                .applyQuaternion(new THREE.Quaternion(...motion.hands[0].release)).x,
            )
          : 0,
      ),
    )
  // Frame the camera on the pattern itself: sample every ball track over
  // one loop and fit the vertical FOV to that bounding box (with margin),
  // so a shin-height 3-cascade fills the view instead of drowning next to
  // the full figure, while a lofty 97531 still fits. Flight heights depend
  // on tempo (ballistic apex scales with beat duration), so this reads
  // opts.tempo at call time; double-click re-frames with current settings.
  // Over another stretch of beats than the loop for an act of a run.
  const frameCamera = (snap: boolean, stretch?: { start: number; len: number }) => {
    cam.thetaT = HOME.theta
    cam.phiT = HOME.phi
    let radius = HOME.radius
    let panZ = HOME.panZ
    const currentSim = sim
    if (currentSim) {
      const { start, len } = stretch ?? currentSim.loop
      let minX = Infinity
      let maxX = -Infinity
      let minZ = Infinity
      let maxZ = -Infinity
      for (const segs of currentSim.ballSegs) {
        for (let i = 0; i <= 200; i++) {
          const t = start + (i / 200) * len
          // not a prop on its way in, or one still to come
          const seg = segmentAt(segs, t)
          if (!seg || t < seg.t0 || (seg.kind === 'flight' && seg.hand === undefined)) continue
          const p = sampleTrack(segs, t, 1 / tempoAt(currentSim, t))
          minX = Math.min(minX, p[0])
          maxX = Math.max(maxX, p[0])
          minZ = Math.min(minZ, p[2])
          maxZ = Math.max(maxZ, p[2])
        }
      }
      if (minX < maxX && (opts.frame?.body || stretch)) {
        // the juggler too, up to the top of the head: from the floor, or in
        // an act from the hips
        minZ = Math.min(minZ, opts.frame?.body ? 0 : HIPS_Z)
        maxZ = Math.max(maxZ, BODY.topZ)
      }
      if (minX < maxX) {
        panZ = (minZ + maxZ) / 2
        const aspect = Math.max(T.camera.aspect, 0.5)
        const halfH = Math.max((maxZ - minZ) / 2, (maxX - minX) / 2 / aspect, 40)
        // the margin, or more for a prop that sticks out past it: the tracks
        // are of the point a prop is held at, a club's by its handle
        const reach = propReach()
        const wide = ((maxX - minX) / 2 + reach * sideways()) / aspect
        const room = Math.max(halfH * 1.45, (halfH + reach) * 1.05, wide * 1.05)
        const fit = room / Math.tan((T.camera.fov * Math.PI) / 360)
        radius = Math.min(2000, Math.max(70, fit))
      }
    }
    cam.radiusT = radius
    cam.panT.set(0, 0, panZ)
    if (snap) {
      cam.theta = cam.thetaT
      cam.phi = cam.phiT
      cam.radius = radius
      cam.pan.copy(cam.panT)
    }
  }
  /** The camera an act asks for, `through` (0 to 1) it. */
  const turnCamera = ({ camera: c = {} }: Act, through: number) => {
    cam.thetaT = HOME.theta + THREE.MathUtils.degToRad((c.turn ?? 0) + (c.drift ?? 0) * through)
  }
  /** Fits the camera to an act's pattern, `from` where to `end`, or to the throws out of it. */
  const frameAct = (act: Act, from: number, end: number, snap: boolean) => {
    frameCamera(snap, { start: from, len: end - from })
    turnCamera(act, 0)
    cam.phiT = HOME.phi - THREE.MathUtils.degToRad(act.camera?.tilt ?? 0)
    cam.radiusT /= act.camera?.zoom ?? 1
    if (snap) [cam.theta, cam.phi, cam.radius] = [cam.thetaT, cam.phiT, cam.radiusT]
  }
  /** Shows the props as `next` has them: only what changes is set. */
  const showProps = (next: ResolvedProp[]) => {
    next.forEach((nr, i) => {
      const cur = propResolved[i]
      if (!cur || nr.type !== cur.type) {
        T.balls[i].geometry.dispose()
        T.balls[i].geometry = propGeometry(nr.type)
        // Leaving a tumbled orientation on a switch to an unoriented ball
        // is invisible (spheres are symmetric) but would linger, so reset.
        if (!nr.motion) T.balls[i].quaternion.identity()
      }
      if (!cur || nr.color !== cur.color) {
        propMaterials(T.balls[i])[PROP_COLOR].color.set(nr.color)
        T.traces[i].line.material.color.set(nr.color)
      }
    })
    propResolved = next
  }
  // During a change each prop has two meshes sharing a centre in the air.
  const blends = new Map<number, { mesh: THREE.Mesh; type: PropType }>()
  const removeBlend = (i: number) => {
    const other = blends.get(i)
    if (!other) return
    other.mesh.removeFromParent()
    other.mesh.geometry.dispose()
    for (const m of propMaterials(other.mesh)) m.dispose()
    blends.delete(i)
    const current = T.balls[i]
    current.scale.setScalar(1)
    propMaterials(current)[PROP_COLOR].color.set(propResolved[i].color)
  }
  const blendProp = (i: number, t: number, beat: number, point: Vec3, track: Segment[]) => {
    const blend = blendAt(looks![i], beat)
    if (!blend) {
      removeBlend(i)
      return
    }
    const { from, to, mix } = blend
    const current = T.balls[i]
    const incoming = propResolved[i] === to
    const other = incoming ? from : to
    if (blends.get(i)?.type !== other.type) {
      removeBlend(i)
      const mesh = new THREE.Mesh(
        propGeometry(other.type),
        propMaterials(current).map((m) => m.clone()),
      )
      T.scene.add(mesh)
      blends.set(i, { mesh, type: other.type })
    }
    const second = blends.get(i)!.mesh
    second.position.set(...point)
    if (other.motion) poseProp(second, segmentAt(track, t), t, other.motion)
    const [a, b] = incoming ? [second, current] : [current, second]
    const center = (mesh: THREE.Mesh, l: Look) =>
      new THREE.Vector3(...(l.motion?.kind.balance ?? [0, 0, 0])).applyQuaternion(mesh.quaternion)
    const left = center(a, from),
      right = center(b, to)
    const shared = a.position.clone().add(left).lerp(b.position.clone().add(right), mix)
    const color = new THREE.Color(from.color).lerp(new THREE.Color(to.color), mix)
    const place = (mesh: THREE.Mesh, offset: THREE.Vector3, weight: number) => {
      const scale = Math.sqrt(weight)
      mesh.scale.setScalar(scale)
      mesh.position.copy(shared).addScaledVector(offset, -scale)
      propMaterials(mesh)[PROP_COLOR].color.copy(color)
    }
    place(a, left, 1 - mix)
    place(b, right, mix)
  }
  /** What the acts have on at beat `tB`: the props, the camera, and whether paths are painted. */
  const playActs = (acts: Act[], tB: number, loopStart: number): boolean => {
    const now = looks!.map((l) => l.findLast(({ from }) => from <= tB) ?? l[0])
    const changed = now.some((l, i) => l !== propResolved[i])
    if (changed) showProps(now)
    const at = Math.max(
      0,
      acts.findLastIndex((a) => a.beat <= tB),
    )
    const next = acts[at + 1]?.beat ?? Infinity
    const until = Math.min(acts[at].until ?? next, next)
    const isLeaving = tB >= until && until < next
    // a longer prop takes more room
    if (changed || at !== shownAct || isLeaving !== wasLeaving) {
      const [from, end] = isLeaving ? [until, next] : [acts[at].beat, until]
      // the last act's pattern goes on for good: its loop shows all of it
      const loops = end > loopStart
      frameAct(
        acts[at],
        loops ? loopStart : from,
        loops ? loopStart + sim!.loop.len : end,
        shownAct < 0,
      )
    }
    if (at !== shownAct) clearTraces()
    shownAct = at
    wasLeaving = isLeaving
    if (acts[at].camera?.drift || isLeaving)
      turnCamera(acts[at], THREE.MathUtils.smoothstep(tB, acts[at].beat, until))
    return acts[at].traces ?? false
  }
  const clearTraces = () => {
    for (const tr of T.traces) {
      tr.count = 0
      tr.line.geometry.instanceCount = 0
    }
  }
  const dbl = () => frameCamera(false)
  const ctx = (e: MouseEvent) => e.preventDefault()
  domEl.addEventListener('pointerdown', down)
  domEl.addEventListener('pointermove', move)
  domEl.addEventListener('pointerup', up)
  domEl.addEventListener('pointercancel', up)
  domEl.addEventListener('wheel', wheel, { passive: false })
  domEl.addEventListener('dblclick', dbl)
  domEl.addEventListener('contextmenu', ctx)

  let finish: {
    shards: ReturnType<typeof shardsFor>
    waiting: WaitingProp[]
    theta: number
    phi: number
    radius: number
    pan: THREE.Vector3
    done: boolean
  } | null = null
  const clearFinish = () => {
    for (const i of blends.keys()) removeBlend(i)
    finish?.shards.dispose()
    finish = null
  }

  // ── animation loop ──
  const tick = (now: number) => {
    raf = requestAnimationFrame(tick)
    const c = cam
    if (clock.last == null) clock.last = now
    const dt = Math.min((now - clock.last) / 1000, 0.1)
    clock.last = now

    // damped camera, moving gently through a run
    const k = 1 - Math.exp(-(looks ? 1.8 : 11) * dt)
    c.theta += (c.thetaT - c.theta) * k
    c.phi += (c.phiT - c.phi) * k
    c.radius += (c.radiusT - c.radius) * k
    c.pan.lerp(c.panT, k)
    syncGrid()

    const currentSim = sim
    if (!currentSim) {
      T.renderer.render(T.scene, T.camera)
      return
    }
    const beatsPerSecond =
      opts.speed * tempoAt(currentSim, start ? start.clock.beat : currentSim.loop.start)
    if (start) {
      if (opts.playing) advanceStart(start.clock, dt, beatsPerSecond)
      if (start.clock.beat >= currentSim.loop.start) {
        clock.beats = start.clock.beat - currentSim.loop.start
        start = null
      }
    } else if (opts.playing) clock.beats += dt * beatsPerSecond
    setBeats(clock.beats, currentSim)
    const playingBeat = start ? start.clock.beat : currentSim.loop.start + clock.beats
    const runBeat = start ? playingBeat : playingBeat + clock.lap * currentSim.loop.len
    const ending = opts.ending && runBeat >= opts.ending.beat ? opts.ending : null
    const elapsed = ending ? (runBeat - ending.beat) / opts.tempo : 0
    const returning = ending && elapsed >= ending.empty
    const tB = returning ? restBeat(currentSim) : (ending?.release ?? playingBeat)
    const beatDur = 1 / tempoAt(currentSim, tB)
    const actBeat = returning ? tB : (ending?.beat ?? runBeat)
    const tracing =
      (looks && opts.acts
        ? playActs(opts.acts, actBeat, currentSim.loop.start)
        : opts.layers.traces) && !ending
    if (ending) {
      if (!finish) {
        opts.onEnding?.()
        const shards = shardsFor(
          ending,
          propResolved.map((p) => p.color),
        )
        T.scene.add(shards.mesh)
        finish = {
          shards,
          waiting: waitingProps(currentSim),
          theta: c.theta,
          phi: c.phi,
          radius: c.radius,
          pan: c.pan.clone(),
          done: false,
        }
      }
      finish.shards.show(elapsed)
      // Follow the falling props to the floor, then settle exactly on the opening shot.
      const down = THREE.MathUtils.smootherstep(elapsed, 0, ending.empty * 0.9)
      const up = THREE.MathUtils.smootherstep(elapsed, ending.empty + 0.12, ending.empty + 0.98)
      const blend = (a: number, b: number, home: number) =>
        THREE.MathUtils.lerp(THREE.MathUtils.lerp(a, b, down), home, up)
      c.theta = blend(finish.theta, HOME.theta, c.thetaT)
      c.phi = blend(finish.phi, 1.28, c.phiT)
      c.radius = blend(finish.radius, Math.max(290, 190 / camera.aspect), c.radiusT)
      c.pan
        .copy(finish.pan)
        .lerp(new THREE.Vector3(0, 0, 63), down)
        .lerp(c.panT, up)
    }
    reportRest(opts.playing && start !== null && atRest(start.clock))
    // a start's hands move before its first throw, which has no beat to tell of
    const firstBeat = start ? Math.min(...start.waiting.map((w) => w.until)) : 0
    const wrapped = clock.prevTB !== null && tB < clock.prevTB
    for (const { motion } of propResolved) if (motion) playLap(motion, clock.lap)
    const tracesJustEnabled = tracing && !tracesWasOn
    tracesWasOn = tracing
    if (wrapped || tracesJustEnabled) clearTraces()
    // Sample at fixed beat intervals to keep traces smooth across frame
    // rates and playback speeds. On mount, setSim or wrap, skip
    // interpolation because the previous beat is absent or belongs to the
    // previous cycle.
    const prevBeat = wrapped || clock.prevTB === null ? tB : clock.prevTB
    if (opts.playing && opts.onBeat && !ending) {
      // the beats passed since the last frame, b in (prevTB, tB]: across a
      // wrap, those up to the loop's end and those from its start. With no
      // last frame (a new pattern, a step), the beat it starts on, if whole.
      const { start, len } = currentSim.loop
      const from = clock.prevTB === null ? Math.ceil(tB) : Math.floor(clock.prevTB) + 1
      if (wrapped) {
        for (let b = from; b < start + len; b++) opts.onBeat(b)
        for (let b = start; b <= tB; b++) opts.onBeat(b)
      } else {
        for (let b = Math.max(firstBeat, from); b <= tB; b++) opts.onBeat(b)
      }
    }
    // Only played frames count: a paused one leaves the last beat ticked, so
    // playing on from it ticks the next.
    if (opts.playing) clock.prevTB = tB

    currentSim.balls.forEach((_ball, i) => {
      const tr = T.traces[i]
      tr.line.visible = tracing
      tr.line.material.linewidth = looks ? ACT_TRACE_WIDTH_PX : TRACE_WIDTH_PX
      const isOn = !start || (looks && tB >= start.waiting[i].until)
      if (tracing && opts.playing && isOn) {
        const span = tB - prevBeat
        const substeps = Math.min(50, Math.max(1, Math.ceil(span / TRACE_STEP_BEATS)))
        for (let s = 1; s <= substeps && tr.count < TRACE_CAP; s++) {
          const tSub = prevBeat + (span * s) / substeps
          const pSub = sampleTrack(currentSim.ballSegs[i], tSub, beatDur)
          const at = tr.count * 3
          tr.arr[at] = pSub[0]
          tr.arr[at + 1] = pSub[1]
          tr.arr[at + 2] = pSub[2]
          // Link the new point to the previous one as one Line2 segment.
          if (tr.count >= 1) {
            const j = (tr.count - 1) * 6
            tr.inst[j] = tr.arr[at - 3]
            tr.inst[j + 1] = tr.arr[at - 2]
            tr.inst[j + 2] = tr.arr[at - 1]
            tr.inst[j + 3] = tr.arr[at]
            tr.inst[j + 4] = tr.arr[at + 1]
            tr.inst[j + 5] = tr.arr[at + 2]
          }
          tr.count++
        }
        tr.line.geometry.instanceCount = Math.max(0, tr.count - 1)
        tr.ib.needsUpdate = true
      }
      if (ending && finish) {
        const caught = ending.caught[i]
        const drop = dropAt(caught, elapsed)
        const p = fallAt(ending.falls[i], elapsed)
        const mesh = T.balls[i]
        mesh.visible = opts.layers.props && (p !== null || drop !== null)
        if (p) {
          mesh.position.set(...p)
          const motion = propResolved[i].motion
          if (motion) {
            poseProp(
              mesh,
              segmentAt(currentSim.ballSegs[i], ending.release),
              ending.release,
              motion,
            )
            mesh.rotateX(elapsed * (i % 2 ? 4 : -4))
          }
        } else if (caught && drop !== null) {
          const home = sampleStart(currentSim, i, finish.waiting[i], tB, beatDur, PILE_RADII)
          const hand = sampleTrack(currentSim.handSegs[caught.hand], tB, beatDur)
          const palm = palmAt(ending, elapsed, caught.hand, hand, hand)
          mesh.position.set(
            home[0],
            home[1],
            home[2] + drop + (elapsed >= caught.at ? palm[2] - hand[2] : 0),
          )
        }
        return
      }
      const p = start
        ? sampleStart(currentSim, i, start.waiting[i], tB, beatDur, PILE_RADII)
        : sampleTrack(currentSim.ballSegs[i], tB, beatDur)
      T.balls[i].position.set(p[0], p[1], p[2])
      const isAway = start?.waiting[i].away && tB < start.waiting[i].until
      T.balls[i].visible = opts.layers.props && !isAway

      const rp = propResolved[i]
      if (rp?.motion) {
        poseProp(T.balls[i], segmentAt(currentSim.ballSegs[i], tB), tB, rp.motion)
      }
      if (looks) blendProp(i, tB, runBeat, p, currentSim.ballSegs[i])
    })

    const showBody = opts.layers.body && !opts.overlay
    const palms: [Vec3, Vec3] = [
      [0, 0, 0],
      [0, 0, 0],
    ]
    // How each hand is held at this moment (animator-core's pose.ts): a catch
    // or throw in a claw or penguin style twists the forearm and curls the fingers.
    const hold: [ReturnType<typeof sampleHandPose>, ReturnType<typeof sampleHandPose>] = [
      sampleHandPose(currentSim.handSegs[0], tB),
      sampleHandPose(currentSim.handSegs[1], tB),
    ]
    // The handle each hand holds or is between: the way it points, and how
    // far the hand is on it, 0 (a ball's hold) to 1.
    const handles: ({ dir: THREE.Vector3; girth: number; weight: number } | null)[] = [null, null]
    // The props each hand holds, for its fingers to close onto, and those an
    // empty hand threw or catches, to stay out of.
    const inHand: [number[], number[]] = [[], []]
    const passing: [number[], number[]] = [[], []]
    for (const hand of [0, 1] as const) {
      const p = sampleTrack(currentSim.handSegs[hand], tB, beatDur)
      // A handle or a band needs a firmer grip than the default cupped palm,
      // and a band gripped from the side the hand turned thumb up.
      const seg = segmentAt(currentSim.handSegs[hand], tB)
      if (seg?.kind === 'carry') {
        const u = segmentU(seg, tB)
        inHand[hand] = seg.props ?? []
        // A held band turns the hand as it is turned itself; an empty hand turns
        // from the grip it threw with to the one it catches with.
        const held = seg.props?.find((id) => holdOf(id) === 'side')
        // The flights it is between are those of the holds before and after.
        const empty = !seg.props?.length
        const segs = currentSim.handSegs[hand]
        const at = empty ? segs.indexOf(seg) : -1
        const thrown = empty ? (segs[at - 1] as CarrySeg | undefined)?.flightOut : undefined
        const caught = empty ? (segs[at + 1] as CarrySeg | undefined)?.flightIn : undefined
        passing[hand] = [propOf(thrown), propOf(caught)].filter((id) => id !== undefined)
        const side = empty
          ? THREE.MathUtils.lerp(
              sideOf(thrown, hand),
              sideOf(caught, hand),
              THREE.MathUtils.smoothstep(u, 0, 1),
            )
          : held === undefined
            ? 0
            : sideGrip(T.balls[held].quaternion)
        // Likewise a handle: the wrist follows a held one, and an empty hand
        // turns from the one it threw to the one it catches.
        const gripped = seg.props?.find((id) => holdOf(id) === 'grip')
        if (gripped !== undefined) {
          const { motion } = propResolved[gripped]
          const track = segmentAt(currentSim.ballSegs[gripped], tB)
          const end = motion && track ? heldEnd(motion, track) : 0
          handles[hand] = {
            dir: reachDir(T.balls[gripped].quaternion, end),
            girth: motion ? girthOf(motion, end) : 0,
            weight: 1,
          }
        } else if (empty) {
          const [a, b] = [handleOf(thrown, 0), handleOf(caught, 1)]
          const s = THREE.MathUtils.smoothstep(u, 0, 1)
          const dir = (a ?? b)?.dir.clone().lerp((b ?? a)!.dir, s)
          // Between opposite ways `dir` shrinks to nothing, and the wrist straightens.
          if (dir)
            handles[hand] = {
              dir,
              girth: THREE.MathUtils.lerp((a ?? b)!.girth, (b ?? a)!.girth, s),
              weight: THREE.MathUtils.lerp(Number(!!a), Number(!!b), s) * dir.length(),
            }
        }
        hold[hand] = {
          twist:
            hold[hand].twist + SIDE_GRIP_TWIST * side + HANDLE_TWIST * (handles[hand]?.weight ?? 0),
          curl: seg.props?.length
            ? Math.max(
                hold[hand].curl,
                gripAt(1, u, gripped === undefined ? undefined : HANDLE_GRIP_EDGE),
              )
            : hold[hand].curl,
        }
      }
      if (ending) {
        const segs = currentSim.handSegs[hand]
        const home = restBeat(currentSim)
        const back = backAt(ending, elapsed)
        const open = openAt(elapsed)
        const initial = sampleHandPose(segs, home)
        const released = sampleHandPose(segs, ending.release)
        hold[hand] = {
          twist: released.twist * (1 - open) + initial.twist * back,
          curl: released.curl * (1 - open) + initial.curl * back,
        }
        handles[hand] = null
        passing[hand] = []
        if (elapsed < ending.over - 0.1)
          inHand[hand] = ending.caught.flatMap((v, i) =>
            v && v.hand === hand && v.at <= elapsed ? [i] : [],
          )
        palms[hand] = palmAt(
          ending,
          elapsed,
          hand,
          sampleTrack(segs, ending.release, beatDur),
          sampleTrack(segs, home, beatDur),
        )
      } else palms[hand] = p
      T.hands[hand].position.set(...palms[hand])
    }
    const avatar = showBody ? figure : null
    if (figure) figure.group.visible = !!avatar
    if (avatar) {
      // A target beyond an arm pulls its shoulder along (animator-core's body model, which the
      // reach check allows for as well). The twist is in turns, positive turning
      // hand 0's palm one way and hand 1's the other, as the pose describes both.
      const turn = (hand: 0 | 1) => (hand === 0 ? -1 : 1) * hold[hand].twist * 2 * Math.PI
      const propsAt = ([0, 1] as const).map((hand) =>
        (inHand[hand].length ? inHand[hand] : passing[hand]).map((id) => {
          const { position, quaternion, scale } = T.balls[id]
          return {
            surface: PROPS[propResolved[id].type].surface,
            toProp: new THREE.Matrix4().compose(position, quaternion, scale).invert(),
          }
        }),
      )
      const grip = (hand: 0 | 1): HandGrip => ({
        curl: hold[hand].curl,
        handle: handles[hand]?.weight ?? 0,
        props: propsAt[hand].length ? propsAt[hand] : undefined,
        holds: inHand[hand].length > 0,
      })
      const { palmDepth, palm, palmSide } = avatar.body
      // The arms with each hand's prop this much further off its palm than where it lies by default.
      const reach = (shift: readonly [number, number]) =>
        solvePose(
          {
            hands: palms,
            holds: handles.map((h, hand): HandHold | undefined => {
              if (!h && !shift[hand]) return undefined
              const at = new THREE.Vector3(palmDepth, palm, palmSide)
              if (h) {
                const [off, along, aside] = avatar.handleAt
                at.lerp(new THREE.Vector3(off + h.girth, along, aside), h.weight)
              }
              at.x += shift[hand]
              return {
                at: at.toArray(),
                handle: h ? { dir: h.dir.toArray(), weight: h.weight } : undefined,
              }
            }) as [HandHold | undefined, HandHold | undefined],
            root: [0, 0, 0],
            forearmTwist: [turn(0), turn(1)],
            armLift: [
              sampleArmLift(currentSim.handSegs[0], tB),
              sampleArmLift(currentSim.handSegs[1], tB),
            ],
          },
          avatar.body,
        )
      // A palm stays out of a prop, and closing on one it comes to rest on it.
      const lying = reach([0, 0])
      const shift = ([0, 1] as const).map((hand) => {
        if (!propsAt[hand].length || inHand[hand].length > 1) return 0
        const off = Math.max(...propsAt[hand].map((prop) => avatar.rest(hand, lying, prop)))
        return off > 0 ? off : inHand[hand].length ? off * hold[hand].curl : 0
      }) as [number, number]
      // A finger meets a prop from one moment to the next. Played, the hand takes a moment to follow.
      const passed = posedAt === null ? 0 : (tB - posedAt) * beatDur
      const ease =
        opts.playing && passed > 0 && passed < 0.25 ? 1 - Math.exp(-passed / GRIP_EASE) : 1
      posedAt = tB
      for (const hand of [0, 1] as const)
        palmShift[hand] = THREE.MathUtils.lerp(palmShift[hand], shift[hand], ease)
      avatar.update(reach(palmShift), [grip(0), grip(1)], ease)
    }
    // The figure has its own hands; the pad marks a hand's place without it.
    for (const hand of [0, 1] as const) T.hands[hand].visible = opts.layers.hands && !avatar
    axes.visible = opts.debug && !opts.overlay
    // Rebuild on the debug rising edge so the overlay reflects the current
    // tempo when it is switched on (setSim covers the debug-already-on case).
    if (opts.debug && !debugWasOn) rebuildDebugOverlay()
    debugWasOn = opts.debug
    debugGroup.visible = opts.debug && !opts.overlay

    // Orbit around the outside of the pattern before closing in at eye level.
    const act = opts.acts?.[shownAct]
    const eyes =
      act?.camera?.eyes && act.until !== undefined
        ? THREE.MathUtils.smootherstep(Math.min(actBeat - act.beat, act.until - actBeat), 0, 5)
        : 0
    const tgt = eyes ? c.pan.clone().lerp(new THREE.Vector3(0, 0, 110), eyes) : c.pan
    const theta = THREE.MathUtils.lerp(
      c.theta,
      -Math.PI / 2,
      THREE.MathUtils.smootherstep(eyes, 0, 1),
    )
    const near = THREE.MathUtils.smootherstep(eyes, 0, 0.92)
    const radius = THREE.MathUtils.lerp(c.radius, 88, near)
    const phi = THREE.MathUtils.lerp(c.phi, 0.82, near)
    const zoom = THREE.MathUtils.lerp(1, Math.min(0.74, 0.78 * camera.aspect), near)
    // Fade the figure before it comes between the lens and the pattern.
    const opacity = 1 - THREE.MathUtils.smootherstep(eyes, 0.23, 0.56)
    if (avatar) {
      avatar.group.visible = opacity > 0
      if (opacity !== figureOpacity) {
        avatar.group.traverse((o) => {
          if (!(o instanceof THREE.Mesh)) return
          for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
            m.opacity = opacity
            if (m.transparent !== opacity < 1) {
              m.transparent = opacity < 1
              m.needsUpdate = true
            }
          }
        })
        figureOpacity = opacity
      }
    }
    if (camera.zoom !== zoom) {
      camera.zoom = zoom
      camera.updateProjectionMatrix()
    }
    T.camera.position.set(
      tgt.x + radius * Math.sin(phi) * Math.cos(theta),
      tgt.y + radius * Math.sin(phi) * Math.sin(theta),
      tgt.z + radius * Math.cos(phi),
    )
    T.camera.lookAt(tgt)
    T.renderer.render(T.scene, T.camera)
    if (ending && finish && !finish.done && elapsed >= ending.over) {
      finish.done = true
      opts.onEnded?.()
    }
  }
  let raf = requestAnimationFrame(tick)

  return {
    setSim(next, simOpts) {
      clearFinish()
      // Soft swap for live choreography edits: same pattern means the same
      // ball/orbit/segment-count structure, so the meshes, traces, clock and
      // camera all stay -- only the sampled geometry changes under them.
      if (simOpts?.soft && next && sim && next.balls.length === T.balls.length) {
        sim = next
        if (start) start.waiting = waitingProps(next)
        propResolved = resolveProps(opts.prop, next)
        syncLooks()
        rebuildPaths()
        rebuildDebugOverlay()
        syncSelection()
        return
      }
      start = null
      reportRest(false)
      for (const m of T.balls) {
        T.scene.remove(m)
        m.geometry.dispose()
        for (const mat of propMaterials(m)) mat.dispose()
      }
      for (const tr of T.traces) {
        T.scene.remove(tr.line)
        tr.line.geometry.dispose()
        ;(tr.line.material as THREE.Material).dispose()
      }
      if (!next) {
        T.balls = []
        T.traces = []
        propResolved = []
        sim = null
        syncLooks()
        clearPaths()
        clearDebugOverlay()
        syncSelection()
        return
      }
      sim = next
      syncLooks()
      propResolved = looks ? looks.map((l) => l[0]) : resolveProps(opts.prop, next)
      T.balls = next.balls.map((_b, i) => {
        const rp = propResolved[i]
        const mesh = new THREE.Mesh(propGeometry(rp.type), [
          new THREE.MeshStandardMaterial({ color: rp.color, roughness: 0.35 }),
          new THREE.MeshStandardMaterial({ color: PROP_TRIM_COLOR, roughness: 0.35 }),
        ])
        T.scene.add(mesh)
        return mesh
      })
      T.traces = next.balls.map((_b, i) => {
        // `arr` accumulates the sampled trace points; `inst` is the per-segment
        // interleaved buffer Line2 draws (start xyz + end xyz per segment). The
        // tick loop appends one segment per new point and bumps instanceCount,
        // so no geometry is reallocated as the trace grows.
        const arr = new Float32Array(TRACE_CAP * 3)
        const inst = new Float32Array((TRACE_CAP - 1) * 6)
        const ib = new THREE.InstancedInterleavedBuffer(inst, 6, 1)
        ib.setUsage(THREE.DynamicDrawUsage)
        const geo = new LineGeometry()
        geo.setAttribute('instanceStart', new THREE.InterleavedBufferAttribute(ib, 3, 0))
        geo.setAttribute('instanceEnd', new THREE.InterleavedBufferAttribute(ib, 3, 3))
        geo.instanceCount = 0
        // depthTest off + late renderOrder: traces are a diagram overlay,
        // always readable over the rig/hands instead of sinking into the
        // dark figure whenever the pattern crosses the body (from the
        // frontal home view, it always does).
        const mat = new LineMaterial({
          color: new THREE.Color(propResolved[i].color).getHex(),
          linewidth: TRACE_WIDTH_PX,
          transparent: true,
          opacity: 0.97,
          depthTest: false,
        })
        mat.resolution.set(el.clientWidth, el.clientHeight)
        const line = new Line2(geo, mat)
        line.renderOrder = 10
        line.frustumCulled = false
        T.scene.add(line)
        return { line, arr, inst, ib, count: 0 }
      })
      clock.beats = 0
      clock.lap = 0
      clock.last = null
      clock.prevTB = null
      rebuildPaths()
      rebuildDebugOverlay()
      syncSelection()
      // jump-cut to the new pattern's framing; damped drift between two
      // unrelated patterns just reads as lag
      frameCamera(true)
    },

    setEditor(next) {
      editorState = next
      if (!next) {
        drag = null
        clearHandles()
        clearPaths()
        return
      }
      // Selected handle: enlarge it (rim scales with it as a child) and make
      // its core opaque so the point the panel is editing stands out.
      const applySel = () => {
        for (const [id, mesh] of handleMeshes) {
          const sel = id === next.selectedId
          mesh.scale.setScalar(sel ? EDITOR_HANDLE_SEL_SCALE : 1)
          ;(mesh.material as THREE.MeshBasicMaterial).opacity = sel ? 0.85 : 0.5
        }
      }
      // Same id set (the common per-drag-frame case): move the existing
      // meshes instead of recreating them, so the handle the pointer is
      // holding stays the same object for the drag's duration.
      const sameSet =
        handleMeshes.size === next.points.length && next.points.every((p) => handleMeshes.has(p.id))
      if (sameSet) {
        for (const p of next.points)
          handleMeshes.get(p.id)!.position.set(p.pos[0], p.pos[1], p.pos[2])
      } else {
        drag = null
        clearHandles()
        for (const p of next.points) {
          const mesh = new THREE.Mesh(handleGeo, handleMats[p.kind])
          mesh.renderOrder = 12
          mesh.userData.id = p.id
          mesh.position.set(p.pos[0], p.pos[1], p.pos[2])
          const rim = new THREE.Mesh(handleRimGeo, handleRimMat)
          rim.renderOrder = 11
          mesh.add(rim) // child: rides the core's position + selection scale
          editorGroup.add(mesh)
          handleMeshes.set(p.id, mesh)
        }
      }
      applySel()
      rebuildPaths()
    },

    setWarningMarkers(markers) {
      clearWarnMarkers()
      for (const mk of markers) {
        const sprite = new THREE.Sprite(warnMat)
        sprite.scale.set(8, 8, 1)
        sprite.position.set(mk.pos[0], mk.pos[1], mk.pos[2])
        sprite.renderOrder = 13
        warnGroup.add(sprite)
        warnSprites.push(sprite)
      }
    },

    setOpts(next) {
      if (next.dark !== opts.dark) {
        handleRimMat.color.setHex(rimColor(next.dark))
        gridMat.color.setHex(rimColor(next.dark))
      }
      if (next.palette !== opts.palette) {
        const p = next.palette
        handMat.color.set(p.hands)
        for (const k of Object.keys(handleMats) as EditorPointKind[])
          handleMats[k].color.set(p.editor[k])
        pathMats.forEach((mats, hand) => mats.forEach((m) => m.color.set(p.handPaths[hand])))
        tickMats.forEach((m, hand) => m.color.set(p.handPaths[hand]))
      }
      const prev = opts
      opts = next
      if (next.overlay !== prev.overlay || next.background !== prev.background) applyBackground()
      // Prop appearance is decoupled from the sim: type/color/style changes
      // re-resolve per-ball appearance and update the existing ball/trace
      // meshes in place, instead of going through setSim (which would reset
      // the clock, camera and traces). Only balls whose shape changed get a
      // new geometry; only changed colors are re-set.
      if (sim && !next.acts && (next.prop !== prev.prop || prev.acts)) {
        showProps(resolveProps(next.prop, sim))
      }
      if (next.acts !== prev.acts) syncLooks()
      if (
        next.selectedProp !== prev.selectedProp ||
        next.prop !== prev.prop ||
        JSON.stringify(next.selectedSpan ?? null) !== JSON.stringify(prev.selectedSpan ?? null)
      )
        syncSelection()
    },

    clearTraces,

    stepBeats(dir) {
      if (!sim) return
      start = null
      setBeats(clock.beats + dir, sim)
      // Manual scrub, not real playback -- prevent the next tick's wrap
      // detector (tB < prevTB) from mistaking a backward step for a loop
      // restart and clearing the orbit traces. Same reset setSim() uses.
      clock.prevTB = null
    },

    stepFrame(dir) {
      if (!sim) return
      start = null
      setBeats(clock.beats + dir * FRAME_STEP_SEC * simTempo(sim, opts.tempo), sim)
      clock.prevTB = null
    },

    seekBeats(beats) {
      if (!sim) return
      start = null
      setBeats(beats, sim)
      clock.prevTB = null
    },

    playStart(beat) {
      clearFinish()
      if (!sim) return
      start = {
        clock: beat === undefined ? startClock(sim) : { beat, wait: 0 },
        waiting: waitingProps(sim),
      }
      clock.beats = 0
      clock.lap = 0
      clock.prevTB = null
      shownAct = -1
      clearTraces()
    },

    timing() {
      if (!sim) return null
      return {
        beat: clock.beats,
        loopBeats: sim.loop.len,
        pathBeats: sim.pathLen,
        simBeat: start ? start.clock.beat : sim.loop.start + clock.beats,
        resting: start !== null && atRest(start.clock),
      }
    },

    resetCamera() {
      frameCamera(false)
    },

    setCameraView(view) {
      if (view === 'front') {
        frameCamera(false)
        return
      }
      const p = VIEW_PRESETS[view]
      cam.thetaT = p.theta
      cam.phiT = p.phi
      cam.radiusT = p.radius
      cam.panT.set(p.pan[0], p.pan[1], p.pan[2])
    },

    getCanvas() {
      return renderer.domElement
    },

    snapshot() {
      // Render once so the readback reflects the current frame even if the loop
      // is paused; preserveDrawingBuffer keeps the pixels around for toDataURL.
      T.renderer.render(T.scene, T.camera)
      return renderer.domElement.toDataURL('image/png')
    },

    dispose() {
      clearFinish()
      disposed = true
      reportRest(false)
      figure?.dispose()
      cancelAnimationFrame(raf)
      ro.disconnect()
      clearHandles()
      clearPaths()
      clearWarnMarkers()
      clearDebugOverlay()
      // Everything still in the scene (props, traces, the figure, hands,
      // the axes); then the pooled parts that may not be in it.
      scene.traverse((o) => {
        if (o instanceof THREE.Sprite) {
          o.material.map?.dispose()
          o.material.dispose()
          return
        }
        const { geometry, material } = o as Partial<THREE.Mesh>
        geometry?.dispose()
        for (const m of Array.isArray(material) ? material : material ? [material] : []) {
          ;(m as THREE.MeshStandardMaterial).map?.dispose()
          m.dispose()
        }
      })
      dbgChordMat.dispose()
      dbgHandleMat.dispose()
      dbgRawMat.dispose()
      dbgCpGeo.dispose()
      dbgCpMat.dispose()
      handleGeo.dispose()
      ghostMat.dispose()
      gridMat.dispose()
      handleRimGeo.dispose()
      handleRimMat.dispose()
      selectedPathMat.dispose()
      warnTexture.dispose()
      warnMat.dispose()
      for (const m of Object.values(handleMats)) m.dispose()
      for (const mats of pathMats) for (const m of mats) m.dispose()
      for (const m of tickMats) m.dispose()
      domEl.removeEventListener('pointerdown', down)
      domEl.removeEventListener('pointermove', move)
      domEl.removeEventListener('pointerup', up)
      domEl.removeEventListener('pointercancel', up)
      domEl.removeEventListener('wheel', wheel)
      domEl.removeEventListener('dblclick', dbl)
      domEl.removeEventListener('contextmenu', ctx)
      renderer.dispose()
      // let the browser have the context back now, not when the canvas is
      // collected: it keeps only a few alive
      renderer.forceContextLoss()
      el.removeChild(renderer.domElement)
    },
  }
}
