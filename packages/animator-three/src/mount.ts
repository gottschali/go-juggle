import * as THREE from 'three'
import { Line2 } from 'three/examples/jsm/lines/Line2.js'
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { sampleTrack, type Sim } from '@gojuggle/animator-core'
import { ARM, SHOULDER, buildJuggler, elbowHint, setLimb, solveElbow } from './rig'
import type { AnimatorThreeHandle, CamState, MountOpts, ThreeState } from './types'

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
  scene.add(gridDark, gridLight)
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

  // LineMaterial (fat lines) needs the viewport size in CSS pixels to convert
  // its pixel-space `linewidth` correctly; kept live so trace materials
  // created later (setSim) and existing ones (resize) both stay correct.
  let viewW = 1
  let viewH = 1
  const resize = () => {
    const w = el.clientWidth
    const h = el.clientHeight
    viewW = w
    viewH = h
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    for (const tr of T.traces) tr.line.material.resolution.set(w, h)
  }
  const ro = new ResizeObserver(resize)
  ro.observe(el)
  resize()

  // ── mutable state this instance owns for its lifetime ──
  let sim: Sim | null = null
  let opts: MountOpts = initialOpts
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
    domEl.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button, shift: e.shiftKey })
    if (pointers.size === 2) {
      const [p, q] = [...pointers.values()]
      pinchDist = Math.hypot(p.x - q.x, p.y - q.y)
    }
    domEl.style.cursor = 'grabbing'
  }
  const move = (e: PointerEvent) => {
    const p = pointers.get(e.pointerId)
    if (!p) return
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
        // Immediate visual clear (not just resetting the counter): the
        // append loop below only runs while playing, so a reset while
        // paused would otherwise leave the old, now-stale polyline on
        // screen until playback resumes.
        tr.line.geometry.setPositions([0, 0, 0, 0, 0, 0])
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
        // LineGeometry has no drawRange-style partial update -- setPositions
        // rebuilds the instanced start/end buffer from whatever's passed, so
        // feed it just the used prefix each frame instead of the full
        // preallocated TRACE_CAP backing array.
        if (tr.count >= 2) tr.line.geometry.setPositions(tr.arr.subarray(0, tr.count * 3))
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
    setSim(next) {
      for (const m of T.balls) {
        T.scene.remove(m)
        m.geometry.dispose()
        ;(m.material as THREE.Material).dispose()
      }
      for (const tr of T.traces) {
        T.scene.remove(tr.line)
        tr.line.geometry.dispose()
        tr.line.material.dispose()
      }
      if (!next) {
        T.balls = []
        T.traces = []
        sim = null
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
        const geo = new LineGeometry()
        // Dummy zero-length segment so instanceStart/instanceEnd exist from
        // frame one -- Line2 errors rendering a LineGeometry that's never
        // had setPositions called at all.
        geo.setPositions([0, 0, 0, 0, 0, 0])
        // depthTest off + late renderOrder: traces are a diagram overlay,
        // always readable over the rig/hands instead of sinking into the
        // dark figure whenever the pattern crosses the body (from the
        // frontal home view, it always does). LineMaterial (fat lines) is
        // used instead of THREE.Line + LineBasicMaterial because
        // LineBasicMaterial's `linewidth` is clamped to 1px on most
        // WebGL/ANGLE backends -- ignored here entirely, not just
        // best-effort; Line2's screen-space quad expansion actually renders
        // at the requested pixel width everywhere.
        const material = new LineMaterial({
          color: ORBIT_COLORS[b.orbit % ORBIT_COLORS.length],
          transparent: true,
          opacity: 0.97,
          linewidth: 2.5,
          depthTest: false,
        })
        material.resolution.set(viewW, viewH)
        const line = new Line2(geo, material)
        line.renderOrder = 10
        line.frustumCulled = false
        T.scene.add(line)
        return { line, arr, count: 0 }
      })
      sim = next
      clock.tSec = 0
      clock.last = null
      clock.prevTB = null
      // jump-cut to the new pattern's framing; damped drift between two
      // unrelated patterns just reads as lag
      frameCamera(true)
    },

    setOpts(next) {
      opts = next
    },

    clearTraces() {
      for (const tr of T.traces) {
        tr.count = 0
        tr.line.geometry.setPositions([0, 0, 0, 0, 0, 0])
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
