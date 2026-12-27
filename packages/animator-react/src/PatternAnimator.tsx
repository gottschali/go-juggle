import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import {
  buildSim,
  dwellPctToBeats,
  withSlotTimes,
  type ChoreoEvent,
  type ThrowStyles,
  type EventChoreo,
  type Rule,
  type Sim,
  type SimInput,
  type SimThrow,
  type Vec3,
  type Violation,
} from '@gojuggle/animator-core'
import { PRESETS, specFor } from '@gojuggle/animator-presets'
import {
  mount,
  DEFAULT_PALETTE,
  DEFAULT_PROP_COLORS,
  type AnimatorThreeHandle,
  type CameraFrame,
  type CameraView,
  type AnimatorTiming,
  type EditorState,
  type EditorPathSpot,
  type EditorPoint,
  type EditorPointKind,
  type Layers,
  type PropStyle,
  type ScenePalette,
  type WarningMarker,
} from '@gojuggle/animator-three'
import { parsePatternForAnimator } from './parsePattern'

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err))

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
  /**
   * A click on a hand path: the host may add a point there (the spot says
   * which hand, the throw of the event whose way it is on, and where).
   * Left out, the paths offer none.
   */
  onAdd?: (spot: EditorPathSpot) => void
  /** A grid's cell in cm, drawn in the drag plane, that drags snap to; left out or 0, none. */
  grid?: number
  /**
   * The handles to show in place of the document's points, and what a drag
   * of one does: for a host that shows the points where the animation has
   * them (a move's own catch among them). `onChange` is then not called by
   * drags; `selectedId` replaces `selected`.
   */
  handles?: {
    points: EditorPoint[]
    selectedId?: string | null
    onMove: (id: string, pos: Vec3) => void
  }
}

const MARKED_KINDS = new Set(['reach', 'collision', 'arms'])
/**
 * The spatial violations among a build's advisory warnings (reach-budget
 * control points, prop collisions, arms through each other), as caution
 * markers where the problem is. Non-spatial warnings (dwell-clamped) carry no
 * position.
 */
const warningMarkers = (warnings: Violation[]): WarningMarker[] =>
  warnings.flatMap((w) => (w.pos && MARKED_KINDS.has(w.kind) ? [{ pos: w.pos, kind: w.kind }] : []))

const pointId = (r: ChoreoPointRef) => `${r.hand}:${r.slot}:${r.kind}:${r.index}`
const parsePointId = (id: string): ChoreoPointRef => {
  const [hand, slot, kind, index] = id.split(':')
  return {
    hand: Number(hand),
    slot: Number(slot),
    kind: kind as EditorPointKind,
    index: Number(index),
  }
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

/** The times key of a via path. */
const timesOf = (path: ViaPath) => (path === 'carryVia' ? 'carryT' : 'emptyT')

/** `doc` with hand `hand`'s slots, its via times written down first (withSlotTimes), changed by `f`. */
const editHand = (
  doc: EventChoreo,
  hand: number,
  f: (ev: ChoreoEvent, slot: number) => ChoreoEvent,
): EventChoreo => ({
  period: doc.period,
  events: doc.events.map((slots, h) => (h !== hand ? slots : withSlotTimes(slots).map(f))),
})

/**
 * Returns a copy of `doc` with a via point inserted into `path` at array index
 * `index` (clamped) of the given hand/slot event, positioned at `pos` and
 * passed at `t` (a fraction of its part's time), halfway between its
 * neighbours' times when left out. The other points keep their times.
 */
export function insertChoreoVia(
  doc: EventChoreo,
  ref: { hand: number; slot: number },
  path: ViaPath,
  index: number,
  pos: Vec3,
  t?: number,
): EventChoreo {
  return editHand(doc, ref.hand, (ev, s) => {
    if (s !== ref.slot) return ev
    const vias = ev[path]
    const times = ev[timesOf(path)] ?? []
    const at = Math.max(0, Math.min(index, vias.length))
    const time = t ?? ((times[at - 1] ?? 0) + (times[at] ?? 1)) / 2
    return {
      ...ev,
      [path]: [...vias.slice(0, at), pos, ...vias.slice(at)],
      [timesOf(path)]: [...times.slice(0, at), time, ...times.slice(at)],
    }
  })
}

/** Returns a copy of `doc` with the addressed via point removed, and its time. */
export function removeChoreoVia(
  doc: EventChoreo,
  ref: { hand: number; slot: number; kind: ViaPath; index: number },
): EventChoreo {
  return editHand(doc, ref.hand, (ev, s) =>
    s !== ref.slot
      ? ev
      : {
          ...ev,
          [ref.kind]: ev[ref.kind].filter((_, i) => i !== ref.index),
          [timesOf(ref.kind)]: (ev[timesOf(ref.kind)] ?? []).filter((_, i) => i !== ref.index),
        },
  )
}

/** Returns a copy of `doc` with the addressed control point moved to `pos`, its time kept. */
export function withChoreoPoint(doc: EventChoreo, ref: ChoreoPointRef, pos: Vec3): EventChoreo {
  return editHand(doc, ref.hand, (ev, s) => {
    if (s !== ref.slot) return ev
    if (ref.kind === 'thr') return { ...ev, thr: pos }
    if (ref.kind === 'cat') return { ...ev, cat: pos }
    return { ...ev, [ref.kind]: ev[ref.kind].map((v, i) => (i === ref.index ? pos : v)) }
  })
}

/** Default prop appearance: plain balls colored by the built-in orbit palette. */
const DEFAULT_PROP: PropStyle = {
  type: 'ball',
  // no spins: each prop type is thrown with its own default (animator-three's PROPS)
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
  /**
   * A choreography of the pattern's own (a trick's), in place of `preset`'s.
   * `preset` still names what it was made from.
   */
  choreo?: EventChoreo
  /**
   * The trick's own rules of the choreography model (a move on chosen
   * throws, an elbow over or under), applied after the movement, the
   * modifiers and `styles`, and also on `choreoEdit`'s document.
   */
  rules?: readonly Rule[]
  /**
   * Keys into animator-presets' MODIFIERS, applied to the preset or `choreo`
   * (reverse, inverted, ...). Not to `choreoEdit`'s document, which is
   * drawn as it is edited.
   */
  modifiers?: readonly string[]
  /** Dwell: the share of its time a hand holds a prop, in percent (dwellPctToBeats). */
  dwellPct: number
  /** Physical juggling pace (beats/s); drives the sim's actual throw physics. */
  tempo: number
  /** Wall-clock playback multiplier, independent of `tempo`. Defaults to 1. */
  speed?: number
  /** How the throws of a multiplex sit in the hand, per throw. Defaults to stacked. */
  styles?: ThrowStyles
  playing: boolean
  /**
   * Plays the pattern from the props resting in the hands,
   * instead of joining its loop; another number plays it again.
   */
  start?: number
  /** Whether a start of an excited pattern begins with the throws that lead into it from the ground state. */
  entry?: boolean
  /** Called with true while a start's props rest in the hands, and false when they are about to be thrown or it is paused. */
  onStartRest?: (resting: boolean) => void
  layers: Layers
  /** Prop shape + per-orbit color palette. Defaults to balls with the built-in palette. */
  prop?: PropStyle
  overlay: boolean
  /** The scene's colors (hand pads, editor overlay). Defaults to animator-three's DEFAULT_PALETTE. */
  palette?: ScenePalette
  /** Exact scene background (any CSS color string). Host apps should read this from their own theme (e.g. Mantine's `--mantine-color-body`) rather than approximate it. Defaults to a dark fallback. */
  background?: string
  /** Selects the editor's light/dark rim and grid color. Defaults to true (dark). */
  dark?: boolean
  /**
   * Shows debug overlays: a scene-origin coordinate-axes gizmo plus each dwell
   * carry's Bezier control polygon and catch/throw velocity arrows. Defaults to
   * false.
   */
  debug?: boolean
  /** URL of the rigged model the juggler is drawn with. Read at mount; without it only the hand pads are drawn. */
  figureUrl?: string
  /** What the camera frames (animator-three's CameraFrame): the pattern, unless it says the juggler too. */
  frame?: CameraFrame
  /** Called with a message when `pattern`/`preset` fail to build a sim, or null once it recovers. */
  onError?: (message: string | null) => void
  /** Called with the advisory violations from the latest successful build (empty when clean). */
  onWarnings?: (warnings: Violation[]) => void
  /** Called with the props (id + orbit) of the latest successful build, so a host can offer per-prop settings. */
  onProps?: (props: PropInfo[]) => void
  /**
   * Called with the latest successful build's sim and the pattern it was
   * built from, or null when it fails: for a host that draws it another way
   * too (the hand paths) or needs the pattern's period (the editor).
   */
  onSim?: (sim: Sim | null, input?: SimInput) => void
  /** Live choreography editing; overrides `preset`'s fn while present. */
  choreoEdit?: ChoreoEditState
  /**
   * Called, while playing, as each beat's throws are made, with them (none
   * on a beat no hand throws on): what a metronome ticks with.
   */
  onThrows?: (throws: SimThrow[]) => void
  /** The prop shown as selected, by its id (PropInfo.id): its path drawn, the others faded. */
  selectedProp?: number | null
  /** The stretch of the selected prop's path to draw, in sim beats; left out for its whole loop. */
  selectedSpan?: [number, number] | null
  /** Called when the scene is clicked without a drag, with the prop under the pointer or null; left out, clicks pick nothing. */
  onPickProp?: (id: number | null) => void
}

export interface PatternAnimatorRef {
  clearTraces: () => void
  stepBeats: (dir: 1 | -1) => void
  stepFrame: (dir: 1 | -1) => void
  /** Puts the clock at a beat of the loop, for a host that drives the time itself (see AnimatorThreeHandle.seekBeats). */
  seekBeats: (beats: number) => void
  /** The clock and the loop's lengths in beats; null before there is a sim. */
  timing: () => AnimatorTiming | null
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
 * Owns only the canvas; host apps supply their own settings UI (see the web
 * app's PatternAnimatorHarness for the dev-harness chrome, or AnimatorSlot
 * for the production widget).
 */
export const PatternAnimator = forwardRef<PatternAnimatorRef, PatternAnimatorProps>(
  function PatternAnimator(
    {
      pattern,
      preset,
      choreo,
      rules,
      modifiers,
      dwellPct,
      tempo,
      speed = 1,
      styles,
      playing,
      start,
      entry = false,
      onStartRest,
      layers,
      prop = DEFAULT_PROP,
      palette = DEFAULT_PALETTE,
      overlay,
      background = '#0b0e14',
      dark = true,
      debug = false,
      figureUrl,
      frame,
      onError,
      onWarnings,
      onProps,
      onSim,
      choreoEdit,
      onThrows,
      selectedProp = null,
      selectedSpan = null,
      onPickProp,
    },
    ref,
  ) {
    const mountRef = useRef<HTMLDivElement>(null)
    const [unsupported, setUnsupported] = useState(false)
    // by value, so a caller need not memoize them
    const stylesKey = JSON.stringify(styles ?? null)
    const choreoKey = JSON.stringify({
      choreo: choreo ?? null,
      modifiers: modifiers ?? [],
      rules: rules ?? [],
    })
    const handleRef = useRef<AnimatorThreeHandle | null>(null)
    const tempoRef = useRef(tempo)
    tempoRef.current = tempo
    // Which pattern/preset/dwell combination the last successful build used;
    // choreography-only rebuilds against the same key swap the sim softly
    // (no clock/camera/trace reset) so control-point drags update live.
    const buildKeyRef = useRef<string | null>(null)
    const editDoc = choreoEdit?.doc
    const editOnChange = choreoEdit?.onChange
    const editOnAdd = choreoEdit?.onAdd
    const editSelected = choreoEdit?.selected ?? null
    // The host's callbacks, read when a build finishes rather than rebuilding
    // when they change: a host that passes a new function each render (an
    // inline arrow) would otherwise rebuild, and so restart the animation,
    // on every render, and each build's callbacks render it again.
    const editHandles = choreoEdit?.handles
    const callbacks = useRef({
      onError,
      onWarnings,
      onProps,
      onSim,
      editOnChange,
      editOnAdd,
      editHandles,
    })
    callbacks.current = {
      onError,
      onWarnings,
      onProps,
      onSim,
      editOnChange,
      editOnAdd,
      editHandles,
    }
    // the host's handles change with every edit; this says when to show them anew
    const handlesKey = editHandles ? JSON.stringify(editHandles.points) : ''
    const hasEditOnChange = editOnChange !== undefined
    const hasEditOnAdd = editOnAdd !== undefined
    // The current pattern's throws by beat, and the host's callback, read
    // by the animator's beat callback, which is set once at mount.
    const throwsRef = useRef<SimThrow[][]>([])
    const entryRef = useRef<SimThrow[]>([])
    const onThrowsRef = useRef(onThrows)
    onThrowsRef.current = onThrows
    const onBeatRef = useRef((beat: number) => {
      if (beat < 0) return onThrowsRef.current?.(entryRef.current.filter((t) => t.beat === beat))
      const byBeat = throwsRef.current
      if (byBeat.length > 0) onThrowsRef.current?.(byBeat[beat % byBeat.length])
    })
    const onStartRestRef = useRef(onStartRest)
    onStartRestRef.current = onStartRest
    const startRestRef = useRef((resting: boolean) => onStartRestRef.current?.(resting))
    // Likewise the host's pick callback, behind one function for the scene's
    // options, which only offer picking while the host listens.
    const onPickPropRef = useRef(onPickProp)
    onPickPropRef.current = onPickProp
    const pickProp = useRef((id: number | null) => onPickPropRef.current?.(id))
    const picking = onPickProp !== undefined
    // the span by its value, so a new array of the same beats builds nothing
    const spanKey = selectedSpan ? selectedSpan.join(',') : ''
    const span = useMemo(
      () => (spanKey ? (spanKey.split(',').map(Number) as [number, number]) : null),
      [spanKey],
    )

    useEffect(() => {
      const el = mountRef.current
      if (!el) return
      let handle: ReturnType<typeof mount>
      try {
        handle = mount(el, {
          tempo,
          speed,
          playing,
          layers,
          prop,
          palette,
          overlay,
          background,
          dark,
          debug,
          figureUrl,
          frame,
          onBeat: onBeatRef.current,
          onStartRest: startRestRef.current,
          selectedProp,
          selectedSpan: span,
          onPickProp: picking ? pickProp.current : undefined,
        })
      } catch (err) {
        console.warn('animator: WebGL unavailable', err)
        setUnsupported(true)
        return
      }
      handleRef.current = handle
      return () => {
        handle.dispose()
        handleRef.current = null
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps -- one-time mount; updates flow through setOpts/setSim below
    }, [])

    useEffect(() => {
      handleRef.current?.setOpts({
        tempo,
        speed,
        playing,
        layers,
        prop,
        palette,
        overlay,
        background,
        dark,
        debug,
        figureUrl,
        frame,
        onBeat: onBeatRef.current,
        onStartRest: startRestRef.current,
        selectedProp,
        selectedSpan: span,
        onPickProp: picking ? pickProp.current : undefined,
      })
    }, [
      tempo,
      speed,
      playing,
      layers,
      prop,
      palette,
      overlay,
      background,
      dark,
      debug,
      figureUrl,
      frame,
      selectedProp,
      span,
      picking,
    ])

    // The pattern read by the engine, apart from the build, so changing the
    // preset, the dwell or the choreography does not read it again.
    const [parsed, setParsed] = useState<{
      pattern: string
      entry: boolean
      input?: SimInput
      error?: string
    } | null>(null)
    useEffect(() => {
      let cancelled = false
      parsePatternForAnimator(pattern, entry).then(
        (input) => {
          if (!cancelled) setParsed({ pattern, entry, input })
        },
        (err: unknown) => {
          if (!cancelled) setParsed({ pattern, entry, error: errorMessage(err) })
        },
      )
      return () => {
        cancelled = true
      }
    }, [pattern, entry])

    // The editor as the last build set it up, so a new selection restyles
    // its points without building again.
    const editorRef = useRef<Omit<EditorState, 'selectedId'> | null>(null)
    const selectedId = editHandles
      ? (editHandles.selectedId ?? null)
      : editSelected
        ? pointId(editSelected)
        : null
    const selectedIdRef = useRef(selectedId)
    selectedIdRef.current = selectedId
    const grid = choreoEdit?.grid ?? 0
    const gridRef = useRef(grid)
    gridRef.current = grid

    useEffect(() => {
      if (!parsed) return
      const handle = handleRef.current
      const { onError, onWarnings, onProps, onSim } = callbacks.current
      const fail = (message: string) => {
        buildKeyRef.current = null
        throwsRef.current = []
        editorRef.current = null
        handle?.setSim(null)
        handle?.setEditor(null)
        onSim?.(null)
        onError?.(message)
      }
      const { input } = parsed
      if (!input) return fail(parsed.error ?? 'invalid pattern')
      const p = PRESETS[preset]
      // what the hands do: the editor's document as it is, else the
      // pattern's own choreography or the preset's, with the modifiers on it
      const own = JSON.parse(choreoKey) as {
        choreo: EventChoreo | null
        modifiers: string[]
        rules: Rule[]
      }
      if (!editDoc && !own.choreo && !p) return fail(`unknown preset: ${preset}`)
      const base = editDoc ?? own.choreo
      let built: ReturnType<typeof buildSim>
      try {
        // Reads the live tempo via ref rather than depending on it directly:
        // tempo is meant to be tweaked smoothly during playback (see the
        // setOpts effect above) without resetting traces/camera on every
        // tick, so it isn't a dep here -- warnings just reflect whichever
        // tempo was current at the last pattern/preset/dwell rebuild.
        const styles = stylesKey === 'null' ? undefined : (JSON.parse(stylesKey) as ThrowStyles)
        built = buildSim(input, {
          dwellBeats: dwellPctToBeats(dwellPct),
          // the editor's document is drawn as it is, the modifiers already in it
          spec: specFor(
            input,
            editDoc
              ? { choreo: editDoc, styles, rules: own.rules }
              : { preset, choreo: base, modifiers: own.modifiers, styles, rules: own.rules },
          ),
          tempo: tempoRef.current,
        })
      } catch (err) {
        return fail(errorMessage(err))
      }
      const { sim, warnings } = built
      throwsRef.current = Array.from({ length: input.fullPeriod }, (_, beat) =>
        input.throws.filter((t) => t.beat === beat),
      )
      entryRef.current = input.entry ?? []
      const buildKey = `${parsed.pattern}|${parsed.entry}|${preset}|${dwellPct}|${stylesKey}|${choreoKey}`
      const soft = editDoc != null && buildKeyRef.current === buildKey
      buildKeyRef.current = buildKey
      handle?.setSim(sim, { soft })
      if (editDoc && hasEditOnChange) {
        editorRef.current = {
          points: callbacks.current.editHandles?.points ?? editorPoints(editDoc),
          // one spatial period of the hand path
          windowBeats: sim.pathLen,
          onMove: (id, pos) => {
            const own = callbacks.current.editHandles
            if (own) return own.onMove(id, pos)
            const changed = parsePointId(id)
            callbacks.current.editOnChange?.(withChoreoPoint(editDoc, changed, pos), changed)
          },
          ...(hasEditOnAdd && {
            onAddPoint: (spot: EditorPathSpot) => callbacks.current.editOnAdd?.(spot),
          }),
        }
        handle?.setEditor({
          ...editorRef.current,
          selectedId: selectedIdRef.current,
          grid: gridRef.current,
        })
      } else {
        editorRef.current = null
        handle?.setEditor(null)
      }
      // Optional-call: during HMR the mounted handle can predate this
      // method (mount() runs once); skip markers rather than throw.
      handle?.setWarningMarkers?.(warningMarkers(warnings))
      onError?.(null)
      onWarnings?.(warnings)
      onProps?.(sim.balls.map((b) => ({ id: b.id, orbit: b.orbit })))
      onSim?.(sim, input)
    }, [parsed, preset, dwellPct, stylesKey, choreoKey, editDoc, hasEditOnChange, hasEditOnAdd])

    // Each start once, when its pattern is built (the effect above runs first).
    const playedStart = useRef<number | undefined>(undefined)
    useEffect(() => {
      if (start === undefined || start === playedStart.current) return
      if (parsed?.pattern !== pattern || parsed.entry !== entry || !buildKeyRef.current) return
      playedStart.current = start
      handleRef.current?.playStart()
    }, [start, parsed, pattern, entry])

    useEffect(() => {
      const editor = editorRef.current
      if (!editor) return
      const points = callbacks.current.editHandles?.points
      if (points) editorRef.current = { ...editor, points }
      handleRef.current?.setEditor({ ...editorRef.current!, selectedId, grid })
    }, [selectedId, grid, handlesKey])

    useImperativeHandle(
      ref,
      () => ({
        clearTraces: () => handleRef.current?.clearTraces(),
        stepBeats: (dir: 1 | -1) => handleRef.current?.stepBeats(dir),
        stepFrame: (dir: 1 | -1) => handleRef.current?.stepFrame(dir),
        seekBeats: (beats: number) => handleRef.current?.seekBeats(beats),
        timing: () => handleRef.current?.timing() ?? null,
        resetCamera: () => handleRef.current?.resetCamera(),
        setCameraView: (view: CameraView) => handleRef.current?.setCameraView(view),
        getCanvas: () => handleRef.current?.getCanvas() ?? null,
        snapshot: () => handleRef.current?.snapshot() ?? null,
      }),
      [],
    )

    return (
      <div ref={mountRef} style={{ position: 'absolute', inset: 0 }}>
        {unsupported && (
          <div style={{ padding: 16, textAlign: 'center', opacity: 0.7 }}>
            3D animation needs WebGL, which this browser could not start.
          </div>
        )}
      </div>
    )
  },
)
