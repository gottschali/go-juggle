import * as THREE from 'three'
import { sampleSeg, sampleTrack, type Sim } from '@gojuggle/animator-core'
import { ARM, SHOULDER, buildJuggler, elbowHint, setLimb, solveElbow } from './rig'
import type {
  AnimatorThreeHandle,
  CamState,
  EditorPointKind,
  EditorState,
  MountOpts,
  ThreeState,
} from './types'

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
// Fixed wall-clock frame step for the harness's frame-level scrub control,
// independent of tempo/speed -- ~1 frame at 120fps.
const FRAME_STEP_SEC = 1 / 120
// Fixed beat interval for trace sampling, independent of display refresh
// rate/tempo/speed -- see the sub-sampling loop in the tick function.
const TRACE_STEP_BEATS = 0.02

// Floor grid palette (the figure's matte gray materials in rig.ts already
// read fine against either background). `opts.background` carries the exact
// page color (host apps read it from their own theme, e.g. Mantine's
// `--mantine-color-body`); the grid has no page-level equivalent to match
// exactly, so it just picks light/dark from `opts.dark`. Building both grids
// up front and toggling `.visible` avoids re-baking GridHelper's per-vertex
// colors on a scheme change.
const GRID_DARK: [number, number] = [0x334155, 0x1b2436]
const GRID_LIGHT: [number, number] = [0xadb5bd, 0xe9ecef]

// Choreography-editor overlay palette. Control-point handles are colored by
// role (release/catch/carry-via/empty-via); the hand-path curves by hand
// (0 = right per the engine's beat-parity convention, jif-io/jlChoreo.ts).
// The hand-path colors sit in the hue gaps of ORBIT_COLORS (a broad pastel
// rainbow: blues/orange/green/pink/purple/yellow/red) -- a deep teal (~170)
// and a bright magenta (~305) that no ball trace uses, so hand paths stay
// tellable-apart from orbits when both layers are on.
const EDITOR_KIND_COLORS: Record<EditorPointKind, number> = {
  thr: 0x4ade80,
  cat: 0xef5350,
  carryVia: 0xffb300,
  emptyVia: 0x90a4ae,
}
const EDITOR_HAND_COLORS = [0x0fd6b0, 0xff2ec4]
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


/**
 * Builds the three.js scene, rig, camera controls and render loop for a
 * pattern animator, mounted into `el`. Ported verbatim (behavior-for-
 * behavior) from the M0/M1 dev-harness prototype
 * (frontend/src/components/PatternAnimatorHarness.tsx) as part of the M2
 * package split -- the imperative scene/ref bookkeeping that used to live in
 * React refs is now just closured local state owned by this instance.
 */
export function mount(el: HTMLElement, initialOpts: MountOpts): AnimatorThreeHandle {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  el.appendChild(renderer.domElement)
  renderer.domElement.style.touchAction = 'none'
  renderer.domElement.style.cursor = 'grab'

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(45, 1, 1, 6000)
  camera.up.set(0, 0, 1)

  scene.add(new THREE.AmbientLight(0xffffff, 0.55))
  const dirLight = new THREE.DirectionalLight(0xffffff, 0.8)
  dirLight.position.set(150, -220, 320)
  scene.add(dirLight)

  const gridDark = new THREE.GridHelper(1600, 50, ...GRID_DARK)
  gridDark.rotation.x = Math.PI / 2
  const gridLight = new THREE.GridHelper(1600, 50, ...GRID_LIGHT)
  gridLight.rotation.x = Math.PI / 2
  // A finer grid over a smaller central area (~20cm cells vs the main grid's
  // 32cm) for closer spatial reference near the juggler. Uniform color (no
  // bright center cross) and lifted a hair off the floor to avoid z-fighting
  // the main grid; toggled together with the floor layer below.
  const gridFineDark = new THREE.GridHelper(640, 32, GRID_DARK[1], GRID_DARK[1])
  gridFineDark.rotation.x = Math.PI / 2
  gridFineDark.position.z = 0.1
  const gridFineLight = new THREE.GridHelper(640, 32, GRID_LIGHT[1], GRID_LIGHT[1])
  gridFineLight.rotation.x = Math.PI / 2
  gridFineLight.position.z = 0.1
  scene.add(gridDark, gridLight, gridFineDark, gridFineLight)
  // ThreeState.grid keeps a reference to one instance for its type; tick()
  // below toggles `gridDark`/`gridLight` visibility directly based on
  // `opts.dark`, not through this field.
  const grid = gridDark

  const rig = buildJuggler(scene)

  const handMat = new THREE.MeshStandardMaterial({ color: 0xd7dde7, roughness: 0.55 })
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

  const T: ThreeState = { renderer, scene, camera, grid, rig, hands, balls: [], traces: [] }

  const resize = () => {
    const w = el.clientWidth
    const h = el.clientHeight
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(resize)
  ro.observe(el)
  resize()

  // ── mutable state this instance owns for its lifetime ──
  let sim: Sim | null = null
  let opts: MountOpts = initialOpts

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
    (Object.keys(EDITOR_KIND_COLORS) as EditorPointKind[]).map((k) => [
      k,
      new THREE.MeshBasicMaterial({
        color: EDITOR_KIND_COLORS[k],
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
  const pathMats = EDITOR_HAND_COLORS.map((color) =>
    [0.95, 0.35].map(
      (opacity) => new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false }),
    ),
  )
  const handleMeshes = new Map<string, THREE.Mesh>()
  let pathLines: THREE.Line[] = []
  const raycaster = new THREE.Raycaster()
  let drag: { id: string; mesh: THREE.Mesh; plane: THREE.Plane; pointerId: number } | null = null

  // ── warning markers: billboarded caution icons pinned at violation spots ──
  const warnGroup = new THREE.Group()
  scene.add(warnGroup)
  const warnTexture = makeWarningTexture()
  const warnMat = new THREE.SpriteMaterial({ map: warnTexture, depthTest: false, transparent: true })
  let warnSprites: THREE.Sprite[] = []
  const clearWarnMarkers = () => {
    for (const s of warnSprites) warnGroup.remove(s)
    warnSprites = []
  }

  const clearHandles = () => {
    for (const m of handleMeshes.values()) editorGroup.remove(m)
    handleMeshes.clear()
  }
  const clearPaths = () => {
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
    const beatDur = 1 / opts.tempo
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
  const pickHandle = (e: PointerEvent): THREE.Mesh | null => {
    if (!editorState || handleMeshes.size === 0) return null
    raycaster.setFromCamera(ndcFromEvent(e), camera)
    const hit = raycaster.intersectObjects([...handleMeshes.values()], false)[0]
    return (hit?.object as THREE.Mesh | undefined) ?? null
  }
  const clock = { tSec: 0, last: null as number | null, prevTB: null as number | null }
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
        drag = { id: mesh.userData.id as string, mesh, plane, pointerId: e.pointerId }
        domEl.style.cursor = 'move'
        // no-op move doubles as a selection signal for the host's editor UI
        const p = mesh.position
        editorState.onMove(drag.id, [p.x, p.y, p.z])
        return
      }
    }
    domEl.setPointerCapture(e.pointerId)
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
        drag.mesh.position.copy(hit)
        editorState?.onMove(drag.id, [hit.x, hit.y, hit.z])
      }
      return
    }
    const p = pointers.get(e.pointerId)
    if (!p) {
      if (editorState && pointers.size === 0 && !drag) {
        domEl.style.cursor = pickHandle(e) ? 'pointer' : 'grab'
      }
      return
    }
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
      const beatDur = 1 / opts.tempo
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
  const shoulderW = (i: number, offY: number) =>
    new THREE.Vector3(SHOULDER[i][0], SHOULDER[i][1] + offY, SHOULDER[i][2])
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

    const currentSim = sim
    if (!currentSim) {
      T.renderer.render(T.scene, T.camera)
      return
    }
    if (opts.playing) clock.tSec += dt * opts.speed

    const beatDur = 1 / opts.tempo
    const loopSec = currentSim.loop.len / opts.tempo
    const local = ((clock.tSec % loopSec) + loopSec) % loopSec
    const tB = currentSim.loop.start + local * opts.tempo
    const offY = opts.walk * local
    const wrapped = clock.prevTB !== null && tB < clock.prevTB
    const tracesJustEnabled = opts.layers.traces && !tracesWasOn
    tracesWasOn = opts.layers.traces
    if (wrapped || tracesJustEnabled)
      for (const tr of T.traces) {
        tr.count = 0
        tr.line.geometry.setDrawRange(0, 0)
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
    clock.prevTB = tB

    currentSim.balls.forEach((_ball, i) => {
      const tr = T.traces[i]
      tr.line.visible = opts.layers.traces
      if (opts.layers.traces && opts.playing) {
        const span = tB - prevBeat
        const substeps = Math.min(50, Math.max(1, Math.ceil(span / TRACE_STEP_BEATS)))
        for (let s = 1; s <= substeps && tr.count < TRACE_CAP; s++) {
          const tSub = prevBeat + (span * s) / substeps
          const pSub = sampleTrack(currentSim.ballSegs[i], tSub, beatDur)
          tr.arr.set([pSub[0], pSub[1] + offY, pSub[2]], tr.count * 3)
          tr.count++
        }
        tr.line.geometry.setDrawRange(0, tr.count)
        tr.line.geometry.attributes.position.needsUpdate = true
      }
      const p = sampleTrack(currentSim.ballSegs[i], tB, beatDur)
      T.balls[i].position.set(p[0], p[1] + offY, p[2])
      T.balls[i].visible = opts.layers.props
    })

    const showBody = opts.layers.body && !opts.overlay
    for (const hand of [0, 1] as const) {
      const p = sampleTrack(currentSim.handSegs[hand], tB, beatDur)
      const target = new THREE.Vector3(p[0], p[1] + offY, p[2])
      T.hands[hand].position.copy(target)
      T.hands[hand].visible = opts.layers.hands
      const arm = T.rig.arms[hand]
      arm.upper.visible = arm.fore.visible = showBody
      if (showBody) {
        const S = shoulderW(hand, offY)
        const [E, Tt] = solveElbow(S, target, ARM.upper, ARM.fore, elbowHint(hand, S, target))
        setLimb(arm.upper, S, E)
        setLimb(arm.fore, E, Tt)
      }
    }

    T.rig.body.position.set(0, offY, 0)
    T.rig.body.visible = showBody
    const floorVisible = opts.layers.floor && !opts.overlay
    gridDark.visible = floorVisible && opts.dark
    gridLight.visible = floorVisible && !opts.dark
    gridFineDark.visible = floorVisible && opts.dark
    gridFineLight.visible = floorVisible && !opts.dark
    T.scene.background = opts.overlay ? null : new THREE.Color(opts.background)

    const tgt = c.pan.clone()
    if (opts.follow) tgt.y += offY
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
        sim = null
        clearPaths()
        return
      }
      T.balls = next.balls.map((b) => {
        const mesh = new THREE.Mesh(
          new THREE.SphereGeometry(4.2, 20, 14),
          new THREE.MeshStandardMaterial({ color: ORBIT_COLORS[b.orbit % ORBIT_COLORS.length], roughness: 0.35 }),
        )
        T.scene.add(mesh)
        return mesh
      })
      T.traces = next.balls.map((b) => {
        const arr = new Float32Array(TRACE_CAP * 3)
        const geo = new THREE.BufferGeometry()
        geo.setAttribute('position', new THREE.BufferAttribute(arr, 3))
        geo.setDrawRange(0, 0)
        // depthTest off + late renderOrder: traces are a diagram overlay,
        // always readable over the rig/hands instead of sinking into the
        // dark figure whenever the pattern crosses the body (from the
        // frontal home view, it always does)
        const line = new THREE.Line(
          geo,
          new THREE.LineBasicMaterial({
            color: ORBIT_COLORS[b.orbit % ORBIT_COLORS.length],
            transparent: true,
            opacity: 0.97,
            // best-effort: most WebGL backends (ANGLE) clamp this to 1, but
            // it's honored on some platforms and harmless where it isn't
            linewidth: 2,
            depthTest: false,
          }),
        )
        line.renderOrder = 10
        line.frustumCulled = false
        T.scene.add(line)
        return { line, arr, count: 0 }
      })
      sim = next
      clock.tSec = 0
      clock.last = null
      clock.prevTB = null
      rebuildPaths()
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
        for (const p of next.points) handleMeshes.get(p.id)!.position.set(p.pos[0], p.pos[1], p.pos[2])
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
      if (next.dark !== opts.dark) handleRimMat.color.setHex(rimColor(next.dark))
      opts = next
    },

    clearTraces() {
      for (const tr of T.traces) {
        tr.count = 0
        tr.line.geometry.setDrawRange(0, 0)
      }
    },

    stepBeats(dir, tempo) {
      if (!sim) return
      const beatDur = 1 / tempo
      const loopSec = sim.loop.len / tempo
      clock.tSec = (((clock.tSec + dir * beatDur) % loopSec) + loopSec) % loopSec
      // Manual scrub, not real playback -- prevent the next tick's wrap
      // detector (tB < prevTB) from mistaking a backward step for a loop
      // restart and clearing the orbit traces. Same reset setSim() uses.
      clock.prevTB = null
    },

    stepFrame(dir) {
      if (!sim) return
      const loopSec = sim.loop.len / opts.tempo
      clock.tSec = (((clock.tSec + dir * FRAME_STEP_SEC) % loopSec) + loopSec) % loopSec
      clock.prevTB = null
    },

    resetCamera() {
      frameCamera(false)
    },

    dispose() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      clearHandles()
      clearPaths()
      clearWarnMarkers()
      handleGeo.dispose()
      handleRimGeo.dispose()
      handleRimMat.dispose()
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
      el.removeChild(renderer.domElement)
    },
  }
}
