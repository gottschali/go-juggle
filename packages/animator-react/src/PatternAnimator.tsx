import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import {
  buildSim,
  choreoFromEvents,
  lcm,
  sampleTrack,
  type ChoreoFn,
  type EventChoreo,
  type Sim,
  type Vec3,
  type Violation,
} from '@gojuggle/animator-core'
import { PRESETS } from '@gojuggle/animator-presets'
import {
  mount,
  DEFAULT_PROP_COLORS,
  type AnimatorThreeHandle,
  type CameraView,
  type EditorPoint,
  type EditorPointKind,
  type Layers,
  type PropStyle,
  type WarningMarker,
} from '@gojuggle/animator-three'
import { parsePatternForAnimator } from './parsePattern'
import { dwellPctToBeats } from './dwell'

/** Addresses one control point inside an EventChoreo document. */
export interface ChoreoPointRef {
  hand: number
  slot: number
  kind: EditorPointKind
  /** Via index; always 0 for thr/cat. */
  index: number
}

/**
 * Live choreography-editing state (dev tooling, see the harness): when
 * present, `doc` replaces the preset's ChoreoFn for the sim build and the
 * canvas shows draggable control points + hand-path curves. Drags call
 * `onChange` with an updated document (and which point moved); the host owns
 * the state and passes the new `doc` back down.
 */
export interface ChoreoEditState {
  doc: EventChoreo
  /** Currently-selected point (from the host panel); the matching handle is highlighted. */
  selected?: ChoreoPointRef | null
  onChange: (next: EventChoreo, changed: ChoreoPointRef) => void
}

/**
 * Locates the spatial violations (reach-budget control points and prop
 * collisions) from a build's advisory warnings, so the scene can pin caution
 * markers where the problem actually is. Non-spatial warnings (dwell-clamped)
 * yield no marker. `choreo`/`sim` are the same ones the sim was built from.
 */
function warningMarkers(warnings: Violation[], choreo: ChoreoFn, sim: Sim, beatDur: number): WarningMarker[] {
  const markers: WarningMarker[] = []
  for (const w of warnings) {
    if (w.kind === 'reach') {
      const m = /hand(\d+) beat(\d+) (\w+)/.exec(w.detail)
      if (!m) continue
      const ev = choreo(Number(m[1]), Number(m[2]))
      const label = m[3]
      let pos: Vec3 | undefined
      if (label === 'thr') pos = ev.thr
      else if (label === 'cat') pos = ev.cat
      else {
        const via = /^(carryVia|emptyVia)(\d+)$/.exec(label)
        if (via) pos = ev[via[1] as 'carryVia' | 'emptyVia'][Number(via[2])]
      }
      if (pos) markers.push({ pos, kind: 'reach' })
    } else if (w.kind === 'collision') {
      const m = /ball(\d+) vs ball\d+ .*@ ([\d.]+)/.exec(w.detail)
      if (!m) continue
      const segs = sim.ballSegs[Number(m[1])]
      if (segs) markers.push({ pos: sampleTrack(segs, Number(m[2]), beatDur), kind: 'collision' })
    }
  }
  return markers
}

const pointId = (r: ChoreoPointRef) => `${r.hand}:${r.slot}:${r.kind}:${r.index}`
const parsePointId = (id: string): ChoreoPointRef => {
  const [hand, slot, kind, index] = id.split(':')
  return { hand: Number(hand), slot: Number(slot), kind: kind as EditorPointKind, index: Number(index) }
}

const editorPoints = (doc: EventChoreo): EditorPoint[] => {
  const pts: EditorPoint[] = []
  doc.events.forEach((slots, hand) => {
    slots.forEach((ev, slot) => {
      const push = (kind: EditorPointKind, index: number, pos: Vec3) =>
        pts.push({ id: pointId({ hand, slot, kind, index }), kind, hand, pos })
      push('thr', 0, ev.thr)
      push('cat', 0, ev.cat)
      ev.carryVia.forEach((v, i) => push('carryVia', i, v))
      ev.emptyVia.forEach((v, i) => push('emptyVia', i, v))
    })
  })
  return pts
}

/** The two editable via-point paths of a ChoreoEvent. */
export type ViaPath = 'carryVia' | 'emptyVia'

/**
 * Returns a copy of `doc` with a via point inserted into `path` at array index
 * `index` (clamped) of the given hand/slot event, positioned at `pos`. Use to
 * build up more complex hand shapes; the caller usually picks `pos` as the
 * midpoint of the neighbours the new point sits between.
 */
export function insertChoreoVia(
  doc: EventChoreo,
  ref: { hand: number; slot: number },
  path: ViaPath,
  index: number,
  pos: Vec3,
): EventChoreo {
  return {
    period: doc.period,
    events: doc.events.map((slots, h) =>
      h !== ref.hand
        ? slots
        : slots.map((ev, s) => {
            if (s !== ref.slot) return ev
            const vias = ev[path]
            const at = Math.max(0, Math.min(index, vias.length))
            return { ...ev, [path]: [...vias.slice(0, at), pos, ...vias.slice(at)] }
          }),
    ),
  }
}

/** Returns a copy of `doc` with the addressed via point removed. */
export function removeChoreoVia(
  doc: EventChoreo,
  ref: { hand: number; slot: number; kind: ViaPath; index: number },
): EventChoreo {
  return {
    period: doc.period,
    events: doc.events.map((slots, h) =>
      h !== ref.hand
        ? slots
        : slots.map((ev, s) =>
            s !== ref.slot ? ev : { ...ev, [ref.kind]: ev[ref.kind].filter((_, i) => i !== ref.index) },
          ),
    ),
  }
}

/** Returns a copy of `doc` with the addressed control point moved to `pos`. */
export function withChoreoPoint(doc: EventChoreo, ref: ChoreoPointRef, pos: Vec3): EventChoreo {
  return {
    period: doc.period,
    events: doc.events.map((slots, h) =>
      h !== ref.hand
        ? slots
        : slots.map((ev, s) => {
            if (s !== ref.slot) return ev
            if (ref.kind === 'thr') return { ...ev, thr: pos }
            if (ref.kind === 'cat') return { ...ev, cat: pos }
            if (ref.kind === 'carryVia')
              return { ...ev, carryVia: ev.carryVia.map((v, i) => (i === ref.index ? pos : v)) }
            return { ...ev, emptyVia: ev.emptyVia.map((v, i) => (i === ref.index ? pos : v)) }
          }),
    ),
  }
}

/** Default prop appearance: plain balls colored by the built-in orbit palette. */
const DEFAULT_PROP: PropStyle = {
  type: 'ball',
  // Both default to the left-right (shoulder) axis so the spin actually reads
  // to an observer: a ring flips end-over-end, a club spins its basic single.
  // Front-back would spin a ring about its own face normal -- invisible.
  ringSpin: { axis: 'x', reverse: false },
  clubSpin: { axis: 'x', reverse: false },
  colors: DEFAULT_PROP_COLORS,
  overrides: {},
}

/** Identifies one prop (ball) in the current pattern, for a host's per-prop settings UI. */
export interface PropInfo {
  id: number
  orbit: number
}

export interface PatternAnimatorProps {
  /** Siteswap notation, parsed via @gojuggle/siteswap-core (the real Go engine). */
  pattern: string
  /** Key into @gojuggle/animator-presets' PRESETS table. */
  preset: string
  /** Dwell as a 0-100% fraction of the available catch-to-throw window. */
  dwellPct: number
  /** Physical juggling pace (beats/s); drives the sim's actual throw physics. */
  tempo: number
  /** Wall-clock playback multiplier, independent of `tempo`. Defaults to 1. */
  speed?: number
  playing: boolean
  layers: Layers
  /** Prop shape + per-orbit color palette. Defaults to balls with the built-in palette. */
  prop?: PropStyle
  follow: boolean
  overlay: boolean
  /** Exact scene background (any CSS color string). Host apps should read this from their own theme (e.g. Mantine's `--mantine-color-body`) rather than approximate it. Defaults to a dark fallback. */
  background?: string
  /** Selects the floor grid's light/dark palette. Defaults to true (dark). */
  dark?: boolean
  /**
   * Shows debug overlays: a scene-origin coordinate-axes gizmo plus each dwell
   * carry's Bezier control polygon and catch/throw velocity arrows. Defaults to
   * false.
   */
  debug?: boolean
  /** Called with a message when `pattern`/`preset` fail to build a sim, or null once it recovers. */
  onError?: (message: string | null) => void
  /** Called with the advisory violations from the latest successful build (empty when clean). */
  onWarnings?: (warnings: Violation[]) => void
  /** Called with the props (id + orbit) of the latest successful build, so a host can offer per-prop settings. */
  onProps?: (props: PropInfo[]) => void
  /** Live choreography editing; overrides `preset`'s fn while present. */
  choreoEdit?: ChoreoEditState
}

export interface PatternAnimatorRef {
  clearTraces: () => void
  stepBeats: (dir: 1 | -1) => void
  stepFrame: (dir: 1 | -1) => void
  resetCamera: () => void
  setCameraView: (view: CameraView) => void
  /** The live WebGL canvas, for host-driven video recording (`captureStream`); null before mount. */
  getCanvas: () => HTMLCanvasElement | null
  /** Current frame as a PNG data URL for a snapshot download; null before mount. */
  snapshot: () => string | null
}

/**
 * Thin widget wiring @gojuggle/siteswap-core (parsing) + animator-core
 * (buildSim) + animator-presets (choreography) into an animator-three scene.
 * Owns only the canvas; host apps supply their own settings UI (see
 * frontend's PatternAnimatorHarness for the dev-harness chrome, or the M5
 * AnimatorSlot integration for the production widget).
 */
export const PatternAnimator = forwardRef<PatternAnimatorRef, PatternAnimatorProps>(
  function PatternAnimator(
    {
      pattern,
      preset,
      dwellPct,
      tempo,
      speed = 1,
      playing,
      layers,
      prop = DEFAULT_PROP,
      follow,
      overlay,
      background = '#0b0e14',
      dark = true,
      debug = false,
      onError,
      onWarnings,
      onProps,
      choreoEdit,
    },
    ref,
  ) {
    const mountRef = useRef<HTMLDivElement>(null)
    const handleRef = useRef<AnimatorThreeHandle | null>(null)
    const tempoRef = useRef(tempo)
    tempoRef.current = tempo
    // Which pattern/preset/dwell combination the last successful build used;
    // choreography-only rebuilds against the same key swap the sim softly
    // (no clock/camera/trace reset) so control-point drags update live.
    const buildKeyRef = useRef<string | null>(null)
    const editDoc = choreoEdit?.doc
    const editOnChange = choreoEdit?.onChange
    const editSelected = choreoEdit?.selected ?? null

    useEffect(() => {
      const el = mountRef.current
      if (!el) return
      const handle = mount(el, { tempo, speed, walk: 0, playing, layers, prop, follow, overlay, background, dark, debug })
      handleRef.current = handle
      return () => {
        handle.dispose()
        handleRef.current = null
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps -- one-time mount; updates flow through setOpts/setSim below
    }, [])

    useEffect(() => {
      handleRef.current?.setOpts({ tempo, speed, walk: 0, playing, layers, prop, follow, overlay, background, dark, debug })
    }, [tempo, speed, playing, layers, prop, follow, overlay, background, dark, debug])

    useEffect(() => {
      let cancelled = false
      parsePatternForAnimator(pattern)
        .then((vals) => {
          if (cancelled) return
          const p = PRESETS[preset]
          // Reads the live tempo via ref rather than depending on it directly:
          // tempo is meant to be tweaked smoothly during playback (see the
          // setOpts effect above) without resetting traces/camera on every
          // tick, so it isn't a dep here -- warnings just reflect whichever
          // tempo was current at the last pattern/preset/dwell rebuild.
          const choreo = editDoc ? choreoFromEvents(editDoc) : p.fn
          const { sim, warnings } = buildSim(vals, {
            dwellBeats: dwellPctToBeats(dwellPct),
            choreo,
            choreoPeriod: editDoc ? editDoc.period : p.period,
            tempo: tempoRef.current,
          })
          const buildKey = `${pattern}|${preset}|${dwellPct}`
          const soft = editDoc != null && buildKeyRef.current === buildKey
          buildKeyRef.current = buildKey
          handleRef.current?.setSim(sim, { soft })
          if (editDoc && editOnChange) {
            handleRef.current?.setEditor({
              points: editorPoints(editDoc),
              // one spatial period of the hand path -- dwell clamps repeat
              // with the pattern, control points with the choreo period
              windowBeats: lcm(lcm(vals.length, 2), editDoc.period),
              selectedId: editSelected ? pointId(editSelected) : null,
              onMove: (id, pos) => {
                const changed = parsePointId(id)
                editOnChange(withChoreoPoint(editDoc, changed, pos), changed)
              },
            })
          } else {
            handleRef.current?.setEditor(null)
          }
          // Optional-call: during HMR the mounted handle can predate this
          // method (mount() runs once); skip markers rather than throw and
          // have the catch below blank the sim as an "Invalid pattern".
          handleRef.current?.setWarningMarkers?.(warningMarkers(warnings, choreo, sim, 1 / tempoRef.current))
          onError?.(null)
          onWarnings?.(warnings)
          onProps?.(sim.balls.map((b) => ({ id: b.id, orbit: b.orbit })))
        })
        .catch((err: unknown) => {
          if (cancelled) return
          buildKeyRef.current = null
          handleRef.current?.setSim(null)
          handleRef.current?.setEditor(null)
          onError?.(err instanceof Error ? err.message : String(err))
        })
      return () => {
        cancelled = true
      }
    }, [pattern, preset, dwellPct, editDoc, editOnChange, editSelected, onError, onWarnings, onProps])

    useImperativeHandle(
      ref,
      () => ({
        clearTraces: () => handleRef.current?.clearTraces(),
        stepBeats: (dir: 1 | -1) => handleRef.current?.stepBeats(dir, tempoRef.current),
        stepFrame: (dir: 1 | -1) => handleRef.current?.stepFrame(dir),
        resetCamera: () => handleRef.current?.resetCamera(),
        setCameraView: (view: CameraView) => handleRef.current?.setCameraView(view),
        getCanvas: () => handleRef.current?.getCanvas() ?? null,
        snapshot: () => handleRef.current?.snapshot() ?? null,
      }),
      [],
    )

    return <div ref={mountRef} style={{ position: 'absolute', inset: 0 }} />
  },
)
