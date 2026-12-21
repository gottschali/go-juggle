import * as THREE from 'three'
import { TeapotGeometry } from 'three/examples/jsm/geometries/TeapotGeometry.js'
import { Line2 } from 'three/examples/jsm/lines/Line2.js'
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import {
  carryDebug,
  gripAt,
  BODY,
  type Body,
  sampleArmLift,
  sampleHandPose,
  solvePose,
  sampleSeg,
  sampleTrack,
  segmentAt,
  segmentU,
  type Ball,
  type Segment,
  type Sim,
  type Vec3,
} from '@gojuggle/animator-core'
import { loadRiggedModel, type RiggedModel } from './mannequin'
import { STICK_PALM, buildHandShape, buildJuggler, poseHandShape } from './rig'
import type {
  AnimatorThreeHandle,
  CamState,
  EditorPathSpot,
  EditorPointKind,
  EditorState,
  MountOpts,
  PropStyle,
  PropType,
  ScenePalette,
  SpinAxis,
  SpinSpec,
  ThreeState,
  ViaPart,
} from './types'

// Default per-orbit prop palette; also the seed host apps should reuse when
// building a PropStyle so an unedited scene matches the renderer's own colors.
export const DEFAULT_PROP_COLORS = [
  '#4fc3f7',
  '#ffb74d',
  '#81c784',
  '#f06292',
  '#ba68c8',
  '#ffd54f',
  '#e57373',
  '#64b5f6',
]
const ORBIT_COLORS = DEFAULT_PROP_COLORS

// The prop shapes the renderer knows how to draw, in menu order.
export const PROP_TYPES: PropType[] = ['ball', 'ring', 'club', 'teapot']
const TRACE_CAP = 6000
// Orbit-trace line width in screen pixels. Line2 honours this on every backend
// (a plain THREE.Line's `linewidth` is clamped to 1 by most WebGL/ANGLE drivers).
const TRACE_WIDTH_PX = 3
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
/** How near (px) the pointer must be to a hand path for a click to add a point there. */
const PATH_PICK_PX = 8

// Floor grid palette (the figure's matte gray materials in rig.ts already
// read fine against either background). `opts.background` carries the exact
// page color (host apps read it from their own theme, e.g. Mantine's
// `--mantine-color-body`); the grid has no page-level equivalent to match
// exactly, so it just picks light/dark from `opts.dark`. Building both grids
// up front and toggling `.visible` avoids re-baking GridHelper's per-vertex
// colors on a scheme change.
// Kept close to the dark background so the floor reads as a subtle reference,
// not a bright wireframe that competes with the props for attention.
const GRID_DARK: [number, number] = [0x232c3b, 0x131922]
const GRID_LIGHT: [number, number] = [0xadb5bd, 0xe9ecef]

// The scene's default colors. Control-point handles are colored by role
// (release/catch/carry-via/empty-via); the hand-path curves by hand (0 =
// right per the engine's beat-parity convention, jif-io/jlChoreo.ts). The
// hand-path colors sit in the hue gaps of the default prop palette (a broad
// pastel rainbow: blues/orange/green/pink/purple/yellow/red) -- a deep teal
// (~170) and a bright magenta (~305) that no ball trace uses, so hand paths
// stay tellable-apart from orbits when both layers are on.
export const DEFAULT_PALETTE: ScenePalette = {
  clothes: '#3b4657',
  skin: '#8a93a5',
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

// Club silhouette (a LatheGeometry profile, cm) revolved around the club's
// long axis: a knobbed handle tapering up into a fat body and a rounded tip.
// Points are [radius, height] centered on 0; makePropGeometry then shifts the
// origin to the hand-grip point (~1/4 above the handle) and stands the club
// upright, so a lateral (x) spin tumbles it end-over-end in the juggling
// plane, matching the sim's SPIN_AXIS_LATERAL flight channel.
const CLUB_PROFILE: [number, number][] = [
  [0.0, -24],
  [1.4, -23],
  [1.1, -20],
  [1.0, -6],
  [1.6, 4],
  [2.8, 14],
  [2.9, 18],
  [2.2, 22],
  [0.0, 24],
]

/**
 * Builds the mesh geometry for one prop type at juggling scale (cm). Balls are
 * spheres (radius 4.2, matching the hand/carry invariant sizing); rings and
 * clubs are built in their rest pose standing upright in +Z (club body up,
 * ring disc in the xz juggling plane). The per-prop spin axis and any held
 * tilt are applied as an orientation quaternion at draw time (see
 * resolveProp/styledSpin), not baked into the geometry.
 */
export function makePropGeometry(type: PropType): THREE.BufferGeometry {
  if (type === 'ring') {
    // A flat disc with a hole (a real juggling ring), not a fat torus:
    // extrude a thin annulus. ExtrudeGeometry builds the disc in the xy plane
    // (extruded along z); stand it up so it lives in the xz plane with its thin
    // axis along y. Any throw orientation is then applied as a pose quaternion.
    const shape = new THREE.Shape()
    shape.absarc(0, 0, 9.6, 0, Math.PI * 2, false)
    const hole = new THREE.Path()
    hole.absarc(0, 0, 7.9, 0, Math.PI * 2, true)
    shape.holes.push(hole)
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.7,
      bevelEnabled: false,
      curveSegments: 48,
    })
    geo.translate(0, 0, -0.35) // center the thin extrusion on its mid-plane
    geo.rotateX(Math.PI / 2)
    return geo
  }
  if (type === 'club') {
    const geo = new THREE.LatheGeometry(
      CLUB_PROFILE.map(([r, h]) => new THREE.Vector2(r, h)),
      24,
    )
    // Keep the mesh origin at the grip, 12 cm above the handle knob.
    geo.translate(0, 12, 0)
    // Map the bulb at +Y to scene up (+Z).
    geo.rotateX(Math.PI / 2)
    return geo
  }
  if (type === 'teapot') {
    // Novelty prop. TeapotGeometry stands up in +y at unit-ish size; scale to
    // roughly ball scale and stand it upright in +z like the other props.
    const geo = new TeapotGeometry(5.5, 8)
    geo.rotateX(Math.PI / 2)
    geo.center()
    return geo
  }
  return new THREE.SphereGeometry(4.2, 20, 14)
}

// Juggling rotation axes (Varkor: x=left-right, y=up-down, z=front-back) mapped
// to scene axes. The scene is z-up, y-depth (toward the viewer/front), x-lateral
// -- so up-down -> scene z, front-back -> scene y, left-right -> scene x.
const AXIS_LATERAL = new THREE.Vector3(1, 0, 0) // scene x
const AXIS_VERTICAL = new THREE.Vector3(0, 0, 1) // scene z
const AXIS_DEPTH = new THREE.Vector3(0, 1, 0) // scene y
const SCENE_AXIS: Record<Exclude<SpinAxis, 'none'>, THREE.Vector3> = {
  x: AXIS_LATERAL,
  y: AXIS_VERTICAL,
  z: AXIS_DEPTH,
}

// Spin-count convention (owner's call, matching standard club juggling): a 3 is
// a single spin, a 5 a double, a 7 a triple -- one extra rotation every two
// heights. Independent of the core sim's siteswap `h-2` channel, which we only
// read to recover the throw height h = storedTurns + 2.
const spinCount = (h: number): number => (h < 3 ? 0 : Math.floor((h - 1) / 2))

// Measure pitch from straight forward (+Y). The bulb rises a little for a
// quick 1 and dips below horizontal as the hand absorbs a spinning catch.
const CLUB_HANDOFF_PITCH = Math.PI / 18
const CLUB_CATCH_DIP = Math.PI / 4

/** Fully resolved per-ball appearance, recomputed when the sim or PropStyle changes. */
interface ResolvedProp {
  type: PropType
  color: string
  /** Balls are symmetric: skip orientation sampling and any held pose. */
  oriented: boolean
  /** Scene-space rotation axis (unused when !oriented or spinning is off). */
  axis: THREE.Vector3
  /** +1 normal, -1 reversed (Varkor's `-`). */
  dir: number
  /** Turns for a throw of height h; the 'none' axis returns 0 (flat, no spin). */
  turnsForHeight: (h: number) => number
  /** Rest/held orientation (club forward tilt, club-flat lie-down); spin composes on top. */
  pose: THREE.Quaternion
  endOverEndClub?: boolean
}

// Lays an upright club (+z long axis) down horizontal along +x, for helicopters
// and flats -- otherwise a vertical club spun about the vertical axis is
// invisible.
const clubLiePose = new THREE.Quaternion().setFromAxisAngle(AXIS_DEPTH, Math.PI / 2)
const clubForwardPose = new THREE.Quaternion().setFromAxisAngle(AXIS_LATERAL, -Math.PI / 2)
const IDENTITY_POSE = new THREE.Quaternion()
// Rings sit turned a quarter-turn about the vertical from the built disc, which
// stands them correctly for the throw rather than flat-on.
const ringPose = new THREE.Quaternion().setFromAxisAngle(AXIS_VERTICAL, Math.PI / 2)
// Teapots (novelty) default to a basic end-over-end spin; overridable per prop.
const TEAPOT_SPIN: SpinSpec = { axis: 'x', reverse: false }

// Rest pose for a club given its spin axis (rings keep their upright disc for
// every axis, so they always use identity). 'y' (helicopter) and 'none' (flat)
// lie the club horizontal; 'x' (end-over-end) tips it forward; 'z' (the frontal
// windmill) stays upright.
function clubPose(axis: SpinAxis): THREE.Quaternion {
  if (axis === 'y' || axis === 'none') return clubLiePose
  if (axis === 'x') return clubForwardPose
  return IDENTITY_POSE
}

/** Resolves one ball's shape, color and spin behaviour from the PropStyle (global + per-id override). */
export function resolveProp(prop: PropStyle, ball: Ball): ResolvedProp {
  const ov = prop.overrides[ball.id]
  const type = ov?.type ?? prop.type
  const palette = prop.colors.length ? prop.colors : ORBIT_COLORS
  const color =
    ov?.color ?? palette[(prop.colorBy === 'prop' ? ball.id : ball.orbit) % palette.length]
  const base = { type, color, dir: 1, turnsForHeight: spinCount, pose: IDENTITY_POSE }
  if (type === 'ball') return { ...base, oriented: false, axis: AXIS_LATERAL }

  // Spin: a per-prop override wins, else the type's global spin (teapots have
  // no global control, just a fixed default).
  const spec =
    prop.overrides[ball.id]?.spin ??
    (type === 'ring' ? prop.ringSpin : type === 'club' ? prop.clubSpin : TEAPOT_SPIN)
  const dir = spec.reverse ? -1 : 1
  const turnsForHeight = spec.axis === 'none' ? () => 0 : spinCount
  const axis = spec.axis === 'none' ? AXIS_LATERAL : SCENE_AXIS[spec.axis]
  if (type === 'ring') {
    // Ring disc keeps its standing pose for every axis; only the rotation axis
    // changes -- left-right = pancake flip, up-down = wheel/flash, front-back
    // = its own axis (no visible flip).
    return { ...base, oriented: true, axis, dir, turnsForHeight, pose: ringPose }
  }
  if (type === 'teapot') {
    return { ...base, oriented: true, axis, dir, turnsForHeight, pose: IDENTITY_POSE }
  }
  // Clubs: end-over-end (x) tips forward and rides the catch down; helicopter
  // (y) and flats lie horizontal; frontal windmill (z) stays upright.
  return {
    ...base,
    oriented: true,
    axis,
    // Around +X, negative rotation takes the forward bulb down at contact.
    dir: spec.axis === 'x' ? -dir : dir,
    turnsForHeight,
    pose: clubPose(spec.axis),
    endOverEndClub: spec.axis === 'x',
  }
}

/** Rotation relative to the grip pose. Spinning flights make whole turns. */
function styledSpin(
  seg: Segment | undefined,
  tB: number,
  rp: ResolvedProp,
  out: THREE.Quaternion,
): THREE.Quaternion {
  if (!seg) return out.identity()
  const u = segmentU(seg, tB)
  if (rp.endOverEndClub) {
    if (seg.kind === 'carry') {
      const to = seg.flightOut?.height === 1 ? CLUB_HANDOFF_PITCH : 0
      if (rp.turnsForHeight(seg.flightIn?.height ?? 0) > 0) {
        // Follow the incoming spin, slowing to a stop a third of the way
        // through the hold. Then ease back to the next release angle.
        const dip = rp.dir * CLUB_CATCH_DIP
        const bottom = 1 / 3
        const pitch =
          u < bottom
            ? dip * (1 - (1 - u / bottom) ** 2)
            : THREE.MathUtils.lerp(dip, to, THREE.MathUtils.smoothstep(u, bottom, 1))
        return out.setFromAxisAngle(rp.axis, pitch)
      }
      const from = seg.flightIn?.height === 1 ? CLUB_HANDOFF_PITCH : 0
      return out.setFromAxisAngle(
        rp.axis,
        THREE.MathUtils.lerp(from, to, THREE.MathUtils.smoothstep(u, 0, 1)),
      )
    }
    if (seg.height === 1) return out.setFromAxisAngle(rp.axis, CLUB_HANDOFF_PITCH)
  }
  if (seg.kind === 'carry') return out.identity()
  return out.setFromAxisAngle(rp.axis, rp.dir * 2 * Math.PI * rp.turnsForHeight(seg.height) * u)
}

// Treat the profile as a shell of uniform thickness. Its surface centroid is
// 4.5 cm toward the bulb from the midpoint, along local +Z after rotateX.
const CLUB_BALANCE_Z = 16.5
const offset = new THREE.Vector3()

/** The mesh starts at the sampled grip position. In flight, keep the balance
 * point on the parabola offset by its release pose. Whole turns bring the
 * grip back to the track at the catch, where the hand takes over the pivot. */
export function poseProp(
  mesh: THREE.Object3D,
  seg: Segment | undefined,
  tB: number,
  rp: ResolvedProp,
) {
  styledSpin(seg, tB, rp, mesh.quaternion).multiply(rp.pose)
  if (rp.type === 'club' && seg?.kind === 'flight' && rp.turnsForHeight(seg.height) > 0) {
    mesh.position.add(offset.set(0, 0, CLUB_BALANCE_Z).applyQuaternion(rp.pose))
    mesh.position.sub(offset.set(0, 0, CLUB_BALANCE_Z).applyQuaternion(mesh.quaternion))
  }
}

/**
 * The sim's beats per second at the tempo, which is in the pattern's beats:
 * a polyrhythm's sim runs on a finer grid, unit beats to one.
 */
const simTempo = (sim: Sim, tempo: number) => tempo * (sim.unit ?? 1)

/**
 * The stick figure's hand is a palm shape the size of the hand shape in rig.ts,
 * so its wrist sits as far behind and under the held prop as that shape's does.
 */
const STICK_BODY: Body = { ...BODY, palm: STICK_PALM.along, palmDepth: STICK_PALM.depth }

/**
 * Builds the three.js scene, rig, camera controls and render loop for a
 * pattern animator, mounted into `el`. The imperative scene bookkeeping is
 * closured local state owned by this instance, so no React refs are needed.
 */
export function mount(el: HTMLElement, initialOpts: MountOpts): AnimatorThreeHandle {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
  })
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

  const gridDark = new THREE.GridHelper(1600, 50, ...GRID_DARK)
  gridDark.rotation.x = Math.PI / 2
  const gridLight = new THREE.GridHelper(1600, 50, ...GRID_LIGHT)
  gridLight.rotation.x = Math.PI / 2
  scene.add(gridDark, gridLight)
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
  // ThreeState.grid keeps a reference to one instance for its type; tick()
  // below toggles `gridDark`/`gridLight` visibility directly based on
  // `opts.dark`, not through this field.
  const grid = gridDark

  const rig = buildJuggler(scene, initialOpts.palette)
  // The rigged figure is fetched the first time 'avatar' is asked for, and
  // replaces the stick figure once it has loaded.
  let figure: RiggedModel | null = null
  let figureRequested = false
  let disposed = false
  const wantAvatar = (o: MountOpts) => o.figure === 'avatar' && !!o.figureUrl
  const requestFigure = (o: MountOpts) => {
    if (figureRequested || !wantAvatar(o)) return
    figureRequested = true
    loadRiggedModel(o.figureUrl!).then(
      (f) => {
        if (disposed) return f.dispose()
        figure = f
        scene.add(f.group)
      },
      (e) => console.warn('animator: avatar not loaded, keeping the stick figure', e),
    )
  }
  requestFigure(initialOpts)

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

  // The pad above is the hand's place; its shape (palm and fingers), which
  // the style of a catch or throw poses, is drawn with it.
  const handShapes = [0, 1].map(() => {
    const shape = buildHandShape(handMat)
    scene.add(shape.group)
    return shape
  })

  const T: ThreeState = { renderer, scene, camera, grid, rig, hands, balls: [], traces: [] }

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

  // Shows opts.selectedProp: its path drawn in its color, the other props and
  // their traces faded, or every prop as it is with none selected. Called
  // whenever the sim, the selection or the props' colors change.
  const syncSelection = () => {
    const s = sim
    const id = opts.selectedProp ?? null
    const on = s !== null && id !== null && id >= 0 && id < T.balls.length
    T.balls.forEach((mesh, i) => {
      const m = mesh.material as THREE.MeshStandardMaterial
      const faded = on && i !== id
      m.transparent = faded
      m.opacity = faded ? UNSELECTED_OPACITY : 1
      m.depthWrite = !faded
      m.needsUpdate = true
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
  const handleMeshes = new Map<string, THREE.Mesh>()
  let pathLines: THREE.Line[] = []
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
  // and on the debug rising edge; static line/mesh objects, not per-frame work.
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
    if (!s) return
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
  const clock = { beats: 0, last: null as number | null, prevTB: null as number | null }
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
  // Frame the camera on the pattern itself: sample every ball track over
  // one loop and fit the vertical FOV to that bounding box (with margin),
  // so a shin-height 3-cascade fills the view instead of drowning next to
  // the full figure, while a lofty 97531 still fits. Flight heights depend
  // on tempo (ballistic apex scales with beat duration), so this reads
  // opts.tempo at call time; double-click re-frames with current settings.
  const frameCamera = (snap: boolean) => {
    cam.thetaT = HOME.theta
    cam.phiT = HOME.phi
    let radius = HOME.radius
    let panZ = HOME.panZ
    const currentSim = sim
    if (currentSim) {
      const beatDur = 1 / simTempo(currentSim, opts.tempo)
      const { start, len } = currentSim.loop
      let minX = Infinity
      let maxX = -Infinity
      let minZ = Infinity
      let maxZ = -Infinity
      for (const segs of currentSim.ballSegs) {
        for (let i = 0; i <= 200; i++) {
          const p = sampleTrack(segs, start + (i / 200) * len, beatDur)
          minX = Math.min(minX, p[0])
          maxX = Math.max(maxX, p[0])
          minZ = Math.min(minZ, p[2])
          maxZ = Math.max(maxZ, p[2])
        }
      }
      if (minX < maxX) {
        panZ = (minZ + maxZ) / 2
        const aspect = Math.max(T.camera.aspect, 0.5)
        const halfH = Math.max((maxZ - minZ) / 2, (maxX - minX) / 2 / aspect, 40)
        const fit = (halfH * 1.45) / Math.tan((T.camera.fov * Math.PI) / 360)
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
  const dbl = () => frameCamera(false)
  const ctx = (e: MouseEvent) => e.preventDefault()
  domEl.addEventListener('pointerdown', down)
  domEl.addEventListener('pointermove', move)
  domEl.addEventListener('pointerup', up)
  domEl.addEventListener('pointercancel', up)
  domEl.addEventListener('wheel', wheel, { passive: false })
  domEl.addEventListener('dblclick', dbl)
  domEl.addEventListener('contextmenu', ctx)

  // ── animation loop ──
  const tick = (now: number) => {
    raf = requestAnimationFrame(tick)
    const c = cam
    if (clock.last == null) clock.last = now
    const dt = Math.min((now - clock.last) / 1000, 0.1)
    clock.last = now

    // damped camera
    const k = 1 - Math.exp(-11 * dt)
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
    const beatDur = 1 / simTempo(currentSim, opts.tempo)
    if (opts.playing) clock.beats += (dt * opts.speed) / beatDur
    clock.beats = mod(clock.beats, currentSim.loop.len)
    const tB = currentSim.loop.start + clock.beats
    const wrapped = clock.prevTB !== null && tB < clock.prevTB
    const tracesJustEnabled = opts.layers.traces && !tracesWasOn
    tracesWasOn = opts.layers.traces
    if (wrapped || tracesJustEnabled)
      for (const tr of T.traces) {
        tr.count = 0
        tr.line.geometry.instanceCount = 0
      }
    // Sub-sample the trace at a fixed beat interval rather than once per
    // rendered frame: a single point per requestAnimationFrame tick ties
    // trace resolution to display refresh rate and playback speed, which
    // reads as jagged/segmented at high tempo/speed or low frame rates.
    // No previous sample to interpolate from right after mount/setSim
    // (prevTB is null) or on the wrap frame (prevTB is stale pre-reset) --
    // treating either as a real "previous beat" would produce one huge span
    // on the first tick, sub-sampled into a few coarse, far-apart points
    // instead of the dense curve (a real bug this comment used to gloss
    // over: the old `-1` sentinel was numerically "less than" any real tB,
    // so it silently took this branch instead of being excluded).
    const prevBeat = wrapped || clock.prevTB === null ? tB : clock.prevTB
    if (opts.playing && opts.onBeat) {
      // the beats passed since the last frame, b in (prevTB, tB]: across a
      // wrap, those up to the loop's end and those from its start. With no
      // last frame (a new pattern, a step), the beat it starts on, if whole.
      const { start, len } = currentSim.loop
      const from = clock.prevTB === null ? Math.ceil(tB) : Math.floor(clock.prevTB) + 1
      if (wrapped) {
        for (let b = from; b < start + len; b++) opts.onBeat(b)
        for (let b = start; b <= tB; b++) opts.onBeat(b)
      } else {
        for (let b = from; b <= tB; b++) opts.onBeat(b)
      }
    }
    // Only played frames count: a paused one leaves the last beat ticked, so
    // playing on from it ticks the next.
    if (opts.playing) clock.prevTB = tB

    currentSim.balls.forEach((_ball, i) => {
      const tr = T.traces[i]
      tr.line.visible = opts.layers.traces
      if (opts.layers.traces && opts.playing) {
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
      const p = sampleTrack(currentSim.ballSegs[i], tB, beatDur)
      T.balls[i].position.set(p[0], p[1], p[2])
      T.balls[i].visible = opts.layers.props
      const rp = propResolved[i]
      if (rp?.oriented) {
        poseProp(T.balls[i], segmentAt(currentSim.ballSegs[i], tB), tB, rp)
      }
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
    for (const hand of [0, 1] as const) {
      const p = sampleTrack(currentSim.handSegs[hand], tB, beatDur)
      // A narrow handle needs a firmer grip than the default cupped palm.
      const seg = segmentAt(currentSim.handSegs[hand], tB)
      if (seg?.kind === 'carry' && seg.props?.some((id) => propResolved[id]?.type === 'club')) {
        hold[hand] = {
          ...hold[hand],
          curl: Math.max(hold[hand].curl, gripAt(1, segmentU(seg, tB))),
        }
      }
      palms[hand] = p
      T.hands[hand].position.set(...palms[hand])
    }
    const avatar = wantAvatar(opts) ? figure : null
    T.rig.setVisible(showBody && !avatar)
    if (figure) figure.group.visible = showBody && !!avatar
    // A target beyond an arm pulls its shoulder along (animator-core's body model, which the
    // reach check allows for as well). The twist is in turns, positive turning
    // hand 0's palm one way and hand 1's the other, as the pose describes both.
    const turn = (hand: 0 | 1) => (hand === 0 ? -1 : 1) * hold[hand].twist * 2 * Math.PI
    const skeleton = solvePose(
      {
        hands: palms,
        root: [0, 0, 0],
        forearmTwist: [turn(0), turn(1)],
        armLift: [
          sampleArmLift(currentSim.handSegs[0], tB),
          sampleArmLift(currentSim.handSegs[1], tB),
        ],
      },
      avatar?.body ?? STICK_BODY,
    )
    if (showBody) {
      if (avatar) avatar.update(skeleton, [hold[0].curl, hold[1].curl])
      else T.rig.update(skeleton)
    }
    // The stick figure's hands are the shapes; the avatar has its own, so the
    // pad that marks a hand's place is only for a figure without real hands.
    for (const hand of [0, 1] as const) {
      T.hands[hand].visible = opts.layers.hands && !(avatar && showBody)
      handShapes[hand].group.visible = opts.layers.hands && showBody && !avatar
      if (!avatar) poseHandShape(handShapes[hand], skeleton, hand, hold[hand].curl)
    }
    const floorVisible = opts.layers.floor && !opts.overlay
    gridDark.visible = floorVisible && opts.dark
    gridLight.visible = floorVisible && !opts.dark
    axes.visible = opts.debug && !opts.overlay
    // Rebuild on the debug rising edge so the overlay reflects the current
    // tempo when it is switched on (setSim covers the debug-already-on case).
    if (opts.debug && !debugWasOn) rebuildDebugOverlay()
    debugWasOn = opts.debug
    debugGroup.visible = opts.debug && !opts.overlay

    const tgt = c.pan
    T.camera.position.set(
      tgt.x + c.radius * Math.sin(c.phi) * Math.cos(c.theta),
      tgt.y + c.radius * Math.sin(c.phi) * Math.sin(c.theta),
      tgt.z + c.radius * Math.cos(c.phi),
    )
    T.camera.lookAt(tgt)
    T.renderer.render(T.scene, T.camera)
  }
  let raf = requestAnimationFrame(tick)

  return {
    setSim(next, simOpts) {
      // Soft swap for live choreography edits: same pattern means the same
      // ball/orbit/segment-count structure, so the meshes, traces, clock and
      // camera all stay -- only the sampled geometry changes under them.
      if (simOpts?.soft && next && sim && next.balls.length === T.balls.length) {
        sim = next
        rebuildPaths()
        rebuildDebugOverlay()
        syncSelection()
        return
      }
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
      if (!next) {
        T.balls = []
        T.traces = []
        propResolved = []
        sim = null
        clearPaths()
        clearDebugOverlay()
        syncSelection()
        return
      }
      propResolved = next.balls.map((b) => resolveProp(opts.prop, b))
      T.balls = next.balls.map((_b, i) => {
        const rp = propResolved[i]
        const mesh = new THREE.Mesh(
          makePropGeometry(rp.type),
          new THREE.MeshStandardMaterial({ color: rp.color, roughness: 0.35 }),
        )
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
      sim = next
      clock.beats = 0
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
        rig.materials.clothes.color.set(p.clothes)
        rig.materials.skin.color.set(p.skin)
        handMat.color.set(p.hands)
        for (const k of Object.keys(handleMats) as EditorPointKind[])
          handleMats[k].color.set(p.editor[k])
        pathMats.forEach((mats, hand) => mats.forEach((m) => m.color.set(p.handPaths[hand])))
      }
      const prev = opts
      opts = next
      if (next.overlay !== prev.overlay || next.background !== prev.background) applyBackground()
      requestFigure(next)
      // Prop appearance is decoupled from the sim: type/color/style changes
      // re-resolve per-ball appearance and update the existing ball/trace
      // meshes in place, instead of going through setSim (which would reset
      // the clock, camera and traces). Only balls whose shape changed get a
      // new geometry; only changed colors are re-set.
      if (sim && next.prop !== prev.prop) {
        const nextResolved = sim.balls.map((b) => resolveProp(next.prop, b))
        nextResolved.forEach((nr, i) => {
          const cur = propResolved[i]
          if (!cur || nr.type !== cur.type) {
            T.balls[i].geometry.dispose()
            T.balls[i].geometry = makePropGeometry(nr.type)
            // Leaving a tumbled orientation on a switch to an unoriented ball
            // is invisible (spheres are symmetric) but would linger, so reset.
            if (!nr.oriented) T.balls[i].quaternion.identity()
          }
          if (!cur || nr.color !== cur.color) {
            ;(T.balls[i].material as THREE.MeshStandardMaterial).color.set(nr.color)
            T.traces[i].line.material.color.set(nr.color)
          }
        })
        propResolved = nextResolved
      }
      if (
        next.selectedProp !== prev.selectedProp ||
        next.prop !== prev.prop ||
        JSON.stringify(next.selectedSpan ?? null) !== JSON.stringify(prev.selectedSpan ?? null)
      )
        syncSelection()
    },

    clearTraces() {
      for (const tr of T.traces) {
        tr.count = 0
        tr.line.geometry.instanceCount = 0
      }
    },

    stepBeats(dir) {
      if (!sim) return
      clock.beats = mod(clock.beats + dir, sim.loop.len)
      // Manual scrub, not real playback -- prevent the next tick's wrap
      // detector (tB < prevTB) from mistaking a backward step for a loop
      // restart and clearing the orbit traces. Same reset setSim() uses.
      clock.prevTB = null
    },

    stepFrame(dir) {
      if (!sim) return
      clock.beats = mod(
        clock.beats + dir * FRAME_STEP_SEC * simTempo(sim, opts.tempo),
        sim.loop.len,
      )
      clock.prevTB = null
    },

    seekBeats(beats) {
      if (!sim) return
      clock.beats = mod(beats, sim.loop.len)
      clock.prevTB = null
    },

    timing() {
      return sim ? { beat: clock.beats, loopBeats: sim.loop.len, pathBeats: sim.pathLen } : null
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
      disposed = true
      figure?.dispose()
      cancelAnimationFrame(raf)
      ro.disconnect()
      clearHandles()
      clearPaths()
      clearWarnMarkers()
      clearDebugOverlay()
      // Everything still in the scene (props, traces, the figure, hands,
      // grids, the axes); then the pooled parts that may not be in it.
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
