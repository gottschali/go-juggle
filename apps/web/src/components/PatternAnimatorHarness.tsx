// go-juggle animator -- dev harness
// Dev-only route mounting @gojuggle/animator-react's <PatternAnimator> with a
// persistent top toolbar (pattern/preset/tempo/speed/dwell -- the primary
// controls) plus a settings popover (layers/view -- secondary) and a bottom
// transport bar. The engine, rig and scene live in the
// @gojuggle/animator-* packages; this file only owns app chrome.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { trickQueries } from '../api/tricks'
import { TrickAnimationBar } from './TrickAnimationBar'
import { BeatStylesMenu } from './BeatStylesMenu'
import { useBeatThrows } from '../lib/beatThrows'
import {
  ActionIcon,
  Alert,
  Button,
  Chip,
  ColorInput,
  CopyButton,
  Divider,
  Flex,
  Group,
  NumberInput,
  Paper,
  Popover,
  SegmentedControl,
  Select,
  Slider,
  Stack,
  Switch,
  Text,
  TextInput,
  Title,
  Tooltip,
  useComputedColorScheme,
} from '@mantine/core'
import {
  AddIcon,
  BeatBackIcon,
  BeatForwardIcon,
  BirdViewIcon,
  ColdPotatoIcon,
  DeleteIcon,
  DwellIcon,
  EditIcon,
  ExitFullscreenIcon,
  ExportIcon,
  FrameBackIcon,
  FrameForwardIcon,
  FrogViewIcon,
  FrontViewIcon,
  FullscreenIcon,
  HotPotatoIcon,
  JugglersViewIcon,
  LayersIcon,
  MetronomeIcon,
  PauseIcon,
  PlayIcon,
  PropColorsIcon,
  RecordIcon,
  ResetCameraIcon,
  SaveIcon,
  SlowMotionIcon,
  SnapshotIcon,
  SpeedIcon,
  StopIcon,
  TrailsIcon,
  VeryFastIcon,
} from '../icons'
import {
  PatternAnimator,
  insertChoreoVia,
  removeChoreoVia,
  withChoreoPoint,
  type ChoreoEditState,
  type ChoreoPointRef,
  type PatternAnimatorRef,
  type PropInfo,
  type ViaPath,
} from '@gojuggle/animator-react'
import { PRESETS } from '@gojuggle/animator-presets'
import {
  dwellBeatsToPct,
  eventsFromChoreo,
  type ThrowStyle,
  type EventChoreo,
  type Vec3,
  type Violation,
} from '@gojuggle/animator-core'
import { choreoToJlHands, serializeJlHands } from '@gojuggle/jif-io'
import {
  PROP_TYPES,
  type CameraView,
  type FigureStyle,
  type Layers,
  type PropOverride,
  type PropStyle,
  type PropType,
  type SpinAxis,
  type SpinSpec,
} from '@gojuggle/animator-three'
import { AVATAR_URL, FIGURE_OPTIONS, useFigureStyle } from '../hooks/useFigureStyle'
import { useMantineBodyColor } from '../hooks/useMantineBodyColor'
import {
  ANIMATOR_DEFAULTS,
  readAnimatorSettings,
  throwStylesOf,
  writeAnimatorSettings,
} from '../lib/animatorSettings'
import { resumeAudio } from '../lib/beatAudio'
import { handTick } from '../lib/siteswapGame/metronome'
import { dangerColor, neutralColor, recordingColor, warningColor } from '../colors'
import { animatorPalette, animatorPropColors } from '../colors'

const QUICK_PATTERNS = ['3', '42', '441', '531', '51', '97531']

// Prop-type menu labels (plural, reading as "the props are ___").
const PROP_LABELS: Record<PropType, string> = {
  ball: 'Balls',
  ring: 'Rings',
  club: 'Clubs',
  teapot: 'Teapots',
}
// Per-prop type labels (singular, for the per-prop override dropdown).
const PROP_LABELS_ONE: Record<PropType, string> = {
  ball: 'Ball',
  ring: 'Ring',
  club: 'Club',
  teapot: 'Teapot',
}
// Generic rotation-axis menu (for props with no throw-specific naming, e.g. teapots).
const AXIS_OPTS: { value: SpinAxis; label: string }[] = [
  { value: 'x', label: 'Left-right' },
  { value: 'y', label: 'Up-down' },
  { value: 'z', label: 'Front-back' },
  { value: 'none', label: 'No spin' },
]

// Rotation-axis menu, labeled by juggling meaning with the throw each maps to
// per prop type. Varkor axes: x=left-right, y=up-down, z=front-back.
const RING_AXIS_OPTS: { value: SpinAxis; label: string }[] = [
  { value: 'x', label: 'Left-right (normal)' },
  { value: 'y', label: 'Up-down (wheel)' },
  { value: 'z', label: 'Front-back (spins in place)' },
  { value: 'none', label: 'No spin (flat)' },
]
const CLUB_AXIS_OPTS: { value: SpinAxis; label: string }[] = [
  { value: 'x', label: 'Left-right (normal)' },
  { value: 'y', label: 'Up-down (helicopter)' },
  { value: 'z', label: 'Front-back (windmill)' },
  { value: 'none', label: 'No spin (flat)' },
]

// Fixed camera viewpoints the transport-bar button cycles through, in order.
// The icon shown is the *current* view; clicking advances to the next.
const CAM_VIEWS: { value: CameraView; label: string; Icon: typeof BirdViewIcon }[] = [
  { value: 'front', label: 'Front view', Icon: FrontViewIcon },
  { value: 'bird', label: 'Bird view (from above)', Icon: BirdViewIcon },
  { value: 'frog', label: 'Frog view (from below)', Icon: FrogViewIcon },
  { value: 'pov', label: "Juggler's view (looking up at the apex)", Icon: JugglersViewIcon },
]

// Default color for a prop with no override: its orbit's palette entry (so
// same-orbit props match, and traces match their prop).
const defaultPropColor = (orbit: number) => animatorPropColors[orbit % animatorPropColors.length]

// The editor overlay's colors, as the scene draws them (animatorPalette).
const EDITOR_LEGEND: { label: string; color: string }[] = [
  { label: 'throw', color: animatorPalette.editor.thr },
  { label: 'catch', color: animatorPalette.editor.cat },
  { label: 'carry via', color: animatorPalette.editor.carryVia },
  { label: 'empty via', color: animatorPalette.editor.emptyVia },
  { label: 'right-hand path', color: animatorPalette.handPaths[0] },
  { label: 'left-hand path', color: animatorPalette.handPaths[1] },
]

// Plain-language help per warning kind (see animator-core/invariants.ts). The
// scene pins a ⚠ marker at reach/collision spots; this explains what to do.
/** Why a dwell above what a short throw allows changes nothing, shown beside the dwell value. */
const DWELL_CAPPED_NOTE =
  'A catch can be held at most a quarter beat less than the throw that landed it is high, so holds after the shortest throws (1s, and 2s at a long dwell) stay shorter than this. For those, raising the dwell changes nothing. Tempo does not matter here: dwell is counted in beats.'

const WARNING_INFO: Record<string, { label: string; explain: string }> = {
  reach: {
    label: 'Out of reach',
    explain:
      'A control point is farther from the shoulder than the arm can extend, so the hand cannot get there. Drag the flagged point (⚠ in the scene) closer to the body.',
  },
  collision: {
    label: 'Props collide',
    explain:
      'Two balls pass through the same spot at the same moment (⚠ marks where). Nudge the throw or catch positions so their paths clear each other.',
  },
}

// localStorage-backed named choreographies (dev tool; presets proper are code
// in animator-presets). Saved docs load back into the editor.
const SAVED_KEY = 'gojuggle:animator:choreo-presets'
const SAVED_PREFIX = 'saved:'
const loadSavedPresets = (): Record<string, EventChoreo> => {
  try {
    const raw = localStorage.getItem(SAVED_KEY)
    return raw ? (JSON.parse(raw) as Record<string, EventChoreo>) : {}
  } catch {
    return {}
  }
}

const midpoint = (a: Vec3, b: Vec3): Vec3 => [
  (a[0] + b[0]) / 2,
  (a[1] + b[1]) / 2,
  (a[2] + b[2]) / 2,
]
const KIND_LABELS: Record<ChoreoPointRef['kind'], string> = {
  thr: 'throw',
  cat: 'catch',
  carryVia: 'carry via',
  emptyVia: 'empty via',
}
const HAND_LABELS = ['right hand', 'left hand']
const pointLabel = (r: ChoreoPointRef) =>
  `${HAND_LABELS[r.hand] ?? `hand ${r.hand}`} · beat ${r.hand + 2 * r.slot} · ${KIND_LABELS[r.kind]}${
    r.kind === 'carryVia' || r.kind === 'emptyVia' ? ` ${r.index + 1}` : ''
  }`

const deriveEditDoc = (presetKey: string): EventChoreo =>
  eventsFromChoreo(PRESETS[presetKey].fn, PRESETS[presetKey].period)

// The pattern shown when the URL names none.
const DEFAULT_PATTERN = '531'

export default function PatternAnimatorHarness() {
  const animatorRef = useRef<PatternAnimatorRef>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const colorScheme = useComputedColorScheme('dark')
  const bodyColor = useMantineBodyColor()
  const [figure, setFigure] = useFigureStyle()
  const [isFullscreen, setIsFullscreen] = useState(false)

  useEffect(() => {
    const onFullscreenChange = () =>
      setIsFullscreen(document.fullscreenElement === stageRef.current)
    document.addEventListener('fullscreenchange', onFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange)
  }, [])

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen()
    else stageRef.current?.requestFullscreen()
  }

  // Harness state is shareable via URL params (?ss=531&preset=factory&
  // dwell=60&tempo=4&speed=1), the format the info page's embed links here
  // with (lib/animatorSettings).
  const [searchParams, setSearchParams] = useSearchParams()
  const initialSs = searchParams.get('ss') ?? DEFAULT_PATTERN
  const [initial] = useState(() => readAnimatorSettings(searchParams))
  // Opened from a trick's page (?trick=<id>): its owner can save the
  // settings back to it.
  const trickId = searchParams.get('trick')
  const trickQuery = useQuery({ ...trickQueries.detail(trickId ?? ''), enabled: !!trickId })
  const [ssText, setSsText] = useState(initialSs)
  const [applied, setApplied] = useState(initialSs)
  const [preset, setPreset] = useState(initial.preset)
  const [dwellPct, setDwellPct] = useState(initial.dwellPct)
  const [tempo, setTempo] = useState(initial.tempo)
  const [speed, setSpeed] = useState(initial.speed)
  const [playing, setPlaying] = useState(true)
  const [metronome, setMetronome] = useState(false)
  const [layers, setLayers] = useState<Layers>({
    props: true,
    hands: true,
    traces: true,
    body: true,
    floor: true,
  })
  const [follow, setFollow] = useState(true)
  // Debug overlays (scene-origin coordinate-axes gizmo + per-carry Bezier
  // control polygon and catch/throw velocity arrows). URL-persisted via
  // ?debug=1 so a debugging view can be shared/reloaded.
  const [debug, setDebug] = useState<boolean>(() => {
    const d = searchParams.get('debug')
    return d === '1' || d === 'true'
  })
  // Which fixed camera preset the view button last selected; the button cycles
  // through CAM_VIEWS and drives the animator imperatively.
  const [camView, setCamView] = useState<CameraView>('front')
  const cycleCamView = () => {
    const idx = CAM_VIEWS.findIndex((v) => v.value === camView)
    const next = CAM_VIEWS[(idx + 1) % CAM_VIEWS.length].value
    setCamView(next)
    animatorRef.current?.setCameraView(next)
  }
  // A new pattern/preset/dwell rebuilds the sim, which re-frames the camera to
  // the front in the renderer; call this from those change handlers so the view
  // button's icon doesn't keep showing a view the camera has already left.
  const resetCamView = () => setCamView('front')
  const applyPattern = (ss: string) => {
    resetCamView()
    setSsText(ss)
    setApplied(ss)
  }
  const changeDwell = (v: number) => {
    resetCamView()
    setDwellPct(v)
  }
  // Prop appearance. The global default shape is URL-persisted (a small
  // shareable enum); spin styles and per-prop overrides stay in-memory. The
  // per-prop rows are driven by `propInfos`, which the animator reports for
  // the current pattern (so we show exactly one row per prop).
  const [propType, setPropType] = useState<PropType>(initial.prop)
  const [ringSpin, setRingSpin] = useState<SpinSpec>({ axis: 'x', reverse: false })
  const [clubSpin, setClubSpin] = useState<SpinSpec>({ axis: 'x', reverse: false })
  const [propOverrides, setPropOverrides] = useState<Record<number, PropOverride>>({})
  const [propInfos, setPropInfos] = useState<PropInfo[]>([])
  // How the throws are made: one style for all, and the throws that differ.
  // Saved with a trick, URL-persisted.
  const [style, setStyle] = useState<ThrowStyle>(initial.style)
  const [throwStyles, setThrowStyles] = useState<Record<string, Partial<ThrowStyle>>>(
    initial.throwStyles,
  )
  const styles = useMemo(
    () => throwStylesOf({ ...ANIMATOR_DEFAULTS, style, throwStyles }),
    [style, throwStyles],
  )
  const beatThrows = useBeatThrows(applied)
  const prop = useMemo<PropStyle>(
    () => ({
      type: propType,
      ringSpin,
      clubSpin,
      colors: animatorPropColors,
      overrides: propOverrides,
    }),
    [propType, ringSpin, clubSpin, propOverrides],
  )
  const handleProps = useCallback((infos: PropInfo[]) => setPropInfos(infos), [])
  // Effective (possibly overridden) type/color for one prop, for the UI.
  const propTypeOf = (info: PropInfo): PropType => propOverrides[info.id]?.type ?? propType
  const propColorOf = (info: PropInfo): string =>
    propOverrides[info.id]?.color ?? defaultPropColor(info.orbit)
  const setOverride = (id: number, patch: PropOverride) =>
    setPropOverrides((cur) => ({ ...cur, [id]: { ...cur[id], ...patch } }))
  // Which spin-style pickers to show: only for prop types actually on screen.
  const anyType = (t: PropType) => propInfos.some((info) => propTypeOf(info) === t)
  // Effective spin for a prop: its own override, else the type's global spin.
  const propSpinOf = (info: PropInfo): SpinSpec => {
    const ov = propOverrides[info.id]?.spin
    if (ov) return ov
    const t = propTypeOf(info)
    return t === 'ring' ? ringSpin : t === 'club' ? clubSpin : { axis: 'x', reverse: false }
  }
  // Axis menu appropriate to a prop's type (rings/clubs get throw names).
  const axisOptsFor = (t: PropType) =>
    t === 'ring' ? RING_AXIS_OPTS : t === 'club' ? CLUB_AXIS_OPTS : AXIS_OPTS
  const [error, setError] = useState<string | null>(null)
  const [warnings, setWarnings] = useState<Violation[]>([])
  // Dismissible warnings (#2): the close button records the current warning
  // signature as dismissed; the alert stays hidden until a fresh build produces
  // a different set of warnings, which no longer matches and re-shows it.
  // Reach and collision warnings are problems with the choreography; a dwell
  // held short is only how the dwell setting works (see dwellCapped below).
  const problems = useMemo(() => warnings.filter((w) => w.kind !== 'dwell-clamped'), [warnings])
  const warningSig = useMemo(() => JSON.stringify(problems), [problems])
  const [dismissedSig, setDismissedSig] = useState<string | null>(null)
  const warningsDismissed = warningSig === dismissedSig
  // Video recording (#4): a MediaRecorder driven off the animator's live canvas.
  const [recording, setRecording] = useState(false)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const recChunksRef = useRef<Blob[]>([])
  useEffect(() => () => recorderRef.current?.stop(), [])
  // Choreography editor (dev tool): the editable EventChoreo document
  // (null = editor off) and the last-touched control point for the numeric
  // readout. Not URL-persisted -- the doc is too big for a query param.
  const [editDoc, setEditDoc] = useState<EventChoreo | null>(null)
  const [editSel, setEditSel] = useState<ChoreoPointRef | null>(null)
  // Named choreographies saved to localStorage, and which one (if any) is
  // currently loaded into the editor.
  const [savedPresets, setSavedPresets] = useState<Record<string, EventChoreo>>(loadSavedPresets)
  const [savedSel, setSavedSel] = useState<string | null>(null)
  const [presetName, setPresetName] = useState('')

  const handleEditChange = useCallback((next: EventChoreo, changed: ChoreoPointRef) => {
    setEditDoc(next)
    setEditSel(changed)
  }, [])
  const choreoEdit = useMemo<ChoreoEditState | undefined>(
    () => (editDoc ? { doc: editDoc, selected: editSel, onChange: handleEditChange } : undefined),
    [editDoc, editSel, handleEditChange],
  )
  // The doc a fresh/reset editor should show: a loaded saved preset if one is
  // active, otherwise the code preset sampled to a document.
  const baseEditDoc = useCallback(
    () => (savedSel && savedPresets[savedSel] ? savedPresets[savedSel] : deriveEditDoc(preset)),
    [savedSel, savedPresets, preset],
  )
  const toggleEditor = () => {
    setEditSel(null)
    setEditDoc((cur) => (cur ? null : baseEditDoc()))
  }

  // ── add/remove via control points (#2) ──
  // Inserts a via at the midpoint of the two path nodes it will sit between,
  // then selects it so the user can immediately drag/tune the new point.
  const addViaAfter = (sel: ChoreoPointRef) => {
    if (!editDoc) return
    const ev = editDoc.events[sel.hand]?.[sel.slot]
    if (!ev) return
    const nextCat = editDoc.events[sel.hand][(sel.slot + 1) % editDoc.events[sel.hand].length].cat
    let path: ViaPath
    let index: number
    let a: Vec3
    let b: Vec3
    if (sel.kind === 'cat') {
      path = 'carryVia'
      index = 0
      a = ev.cat
      b = ev.carryVia[0] ?? ev.thr
    } else if (sel.kind === 'thr') {
      path = 'emptyVia'
      index = 0
      a = ev.thr
      b = ev.emptyVia[0] ?? nextCat
    } else {
      path = sel.kind
      index = sel.index + 1
      a = ev[path][sel.index]
      b =
        path === 'carryVia'
          ? (ev.carryVia[sel.index + 1] ?? ev.thr)
          : (ev.emptyVia[sel.index + 1] ?? nextCat)
    }
    setEditDoc(insertChoreoVia(editDoc, sel, path, index, midpoint(a, b)))
    setEditSel({ hand: sel.hand, slot: sel.slot, kind: path, index })
  }
  const removeVia = (sel: ChoreoPointRef) => {
    if (!editDoc || (sel.kind !== 'carryVia' && sel.kind !== 'emptyVia')) return
    setEditDoc(
      removeChoreoVia(editDoc, {
        hand: sel.hand,
        slot: sel.slot,
        kind: sel.kind,
        index: sel.index,
      }),
    )
    setEditSel(null)
  }

  // ── save / load / delete named choreographies (#4) ──
  const persistSaved = (next: Record<string, EventChoreo>) => {
    setSavedPresets(next)
    try {
      localStorage.setItem(SAVED_KEY, JSON.stringify(next))
    } catch {
      /* private-mode / quota: keep the in-memory copy, skip persistence */
    }
  }
  const saveCurrentPreset = () => {
    const name = presetName.trim()
    if (!name || !editDoc) return
    persistSaved({ ...savedPresets, [name]: editDoc })
    setSavedSel(name)
    setPresetName('')
  }
  const loadSavedPreset = (name: string) => {
    const doc = savedPresets[name]
    if (!doc) return
    setSavedSel(name)
    setEditSel(null)
    setEditDoc(doc)
  }
  const deleteSavedPreset = (name: string) => {
    const next = { ...savedPresets }
    delete next[name]
    persistSaved(next)
    if (savedSel === name) {
      setSavedSel(null)
      setEditSel(null)
      setEditDoc((cur) => (cur ? deriveEditDoc(preset) : cur))
    }
  }

  // JugglingLab `hands=` string for the current doc (#6), empty when no editor.
  const jlHandsExport = useMemo(
    () => (editDoc ? serializeJlHands(choreoToJlHands(editDoc)) : ''),
    [editDoc],
  )

  const selPos: Vec3 | undefined = useMemo(() => {
    if (!editDoc || !editSel) return undefined
    const ev = editDoc.events[editSel.hand]?.[editSel.slot]
    if (!ev) return undefined
    if (editSel.kind === 'thr' || editSel.kind === 'cat') return ev[editSel.kind]
    return ev[editSel.kind][editSel.index]
  }, [editDoc, editSel])
  const setSelAxis = (axis: 0 | 1 | 2, value: number | string) => {
    if (!editDoc || !editSel || !selPos || typeof value !== 'number' || !Number.isFinite(value))
      return
    const pos: Vec3 = [selPos[0], selPos[1], selPos[2]]
    pos[axis] = value
    setEditDoc(withChoreoPoint(editDoc, editSel, pos))
  }

  useEffect(() => {
    setSearchParams(
      (prev) => {
        const sync = (key: string, value: string, def: string) => {
          if (value === def) prev.delete(key)
          else prev.set(key, value)
        }
        sync('ss', applied, DEFAULT_PATTERN)
        writeAnimatorSettings(prev, {
          preset,
          dwellPct,
          tempo,
          speed,
          prop: propType,
          style,
          throwStyles,
        })
        sync('debug', debug ? '1' : '', '')
        return prev
      },
      { replace: true },
    )
  }, [
    applied,
    preset,
    dwellPct,
    tempo,
    speed,
    propType,
    style,
    throwStyles,
    debug,
    setSearchParams,
  ])

  const choosePreset = (key: string) => {
    resetCamView()
    setSavedSel(null)
    setPreset(key)
    const auto = PRESETS[key].auto
    if (auto) {
      if (auto.pattern) {
        setSsText(auto.pattern)
        setApplied(auto.pattern)
      }
      if (auto.dwell) setDwellPct(dwellBeatsToPct(auto.dwell))
      if (auto.tempo) setTempo(auto.tempo)
    }
    // an open editor re-derives from the new preset, discarding edits --
    // the doc's slot layout only makes sense for the preset it came from
    setEditSel(null)
    setEditDoc((cur) => (cur ? deriveEditDoc(key) : cur))
  }

  const activeLayerKeys = (Object.keys(layers) as (keyof Layers)[]).filter((k) => layers[k])
  const handleLayersChange = (keys: string[]) => {
    const next = { ...layers }
    for (const k of Object.keys(next) as (keyof Layers)[]) next[k] = keys.includes(k)
    setLayers(next)
  }

  const activePreset = PRESETS[preset]

  const warningSummary = useMemo(() => {
    const counts = new Map<string, number>()
    for (const w of problems) counts.set(w.kind, (counts.get(w.kind) ?? 0) + 1)
    return [...counts.entries()].map(([kind, count]) => `${count} ${kind}`).join(', ')
  }, [problems])

  // Only worth saying once the dwell has been moved off what the pattern starts
  // with: that is when no visible change is a surprise.
  const defaultDwellPct = activePreset?.auto?.dwell
    ? dwellBeatsToPct(activePreset.auto.dwell)
    : ANIMATOR_DEFAULTS.dwellPct
  const dwellCapped =
    Math.round(dwellPct) !== Math.round(defaultDwellPct) &&
    warnings.some((w) => w.kind === 'dwell-clamped')

  // ── canvas snapshot / video recording ──
  // A stem for downloaded files, tagged with the current pattern + preset.
  const captureStem = () => `juggle-${applied}-${preset}`.replace(/[^\w.-]+/g, '_')
  const downloadUrl = (url: string, name: string) => {
    const a = document.createElement('a')
    a.href = url
    a.download = name
    a.click()
  }
  const takeSnapshot = () => {
    const url = animatorRef.current?.snapshot()
    if (url) downloadUrl(url, `${captureStem()}.png`)
  }
  // Best webm/mp4 codec the browser will record; '' lets MediaRecorder default.
  const pickRecMime = () =>
    ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find(
      (t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t),
    ) ?? ''
  const startRecording = () => {
    const canvas = animatorRef.current?.getCanvas()
    if (!canvas || typeof canvas.captureStream !== 'function') return
    let rec: MediaRecorder
    try {
      const mime = pickRecMime()
      rec = new MediaRecorder(canvas.captureStream(30), mime ? { mimeType: mime } : undefined)
    } catch {
      return // recording unsupported here; leave the button un-toggled
    }
    recChunksRef.current = []
    rec.ondataavailable = (e) => e.data.size > 0 && recChunksRef.current.push(e.data)
    rec.onstop = () => {
      const blob = new Blob(recChunksRef.current, { type: rec.mimeType || 'video/webm' })
      const ext = blob.type.includes('mp4') ? 'mp4' : 'webm'
      const url = URL.createObjectURL(blob)
      downloadUrl(url, `${captureStem()}.${ext}`)
      setTimeout(() => URL.revokeObjectURL(url), 2000)
    }
    rec.start()
    recorderRef.current = rec
    setRecording(true)
  }
  const stopRecording = () => {
    recorderRef.current?.stop()
    recorderRef.current = null
    setRecording(false)
  }
  const toggleRecording = () => (recording ? stopRecording() : startRecording())

  return (
    // dvh, not vh: on a phone 100vh counts the space behind the browser's
    // address bar, so the canvas would run past the bottom of the screen.
    <Flex direction="column" h="calc(100dvh - 96px)">
      {/* Normal document flow, not floated over the canvas: the toolbar can
          wrap to 2+ lines and grow when a warning/error alert appears, so it
          must claim real layout height -- overlaying it on the canvas (as
          an earlier gear icon + corner alerts did) hides whatever
          the toolbar covers, which clipped tall throws' apexes (531's peak
          sat right behind the toolbar). The canvas area below gets the
          remaining flex space and resizes live via mount.ts's
          ResizeObserver. */}
      <Stack gap="xs" p="xs">
        {trickQuery.data ? (
          <TrickAnimationBar
            trick={trickQuery.data}
            settings={{ preset, dwellPct, tempo, speed, prop: propType, style, throwStyles }}
          />
        ) : null}
        <Paper shadow="md" radius="md" p="xs">
          <Group gap="md" wrap="wrap" align="flex-end">
            <Stack gap={4}>
              <Text size="xs" fw={600} tt="uppercase" c="dimmed">
                Siteswap pattern
              </Text>
              <Group gap="xs" wrap="nowrap">
                <TextInput
                  aria-label="Siteswap pattern"
                  size="xs"
                  w={90}
                  value={ssText}
                  onChange={(e) => setSsText(e.currentTarget.value)}
                  onKeyDown={(e) => e.key === 'Enter' && applyPattern(ssText)}
                />
                <Button size="xs" onClick={() => applyPattern(ssText)}>
                  Apply
                </Button>
              </Group>
            </Stack>

            <Chip.Group
              value={applied}
              onChange={(v) => {
                if (typeof v !== 'string') return
                applyPattern(v)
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

            <Divider orientation="vertical" />

            <Stack gap={4}>
              <Text size="xs" fw={600} tt="uppercase" c="dimmed">
                Choreography
              </Text>
              <Group gap="xs" wrap="nowrap">
                <Select
                  aria-label="Choreography"
                  size="xs"
                  w={170}
                  value={savedSel ? `${SAVED_PREFIX}${savedSel}` : preset}
                  onChange={(v) => {
                    if (!v) return
                    if (v.startsWith(SAVED_PREFIX)) loadSavedPreset(v.slice(SAVED_PREFIX.length))
                    else choosePreset(v)
                  }}
                  allowDeselect={false}
                  data={[
                    {
                      group: 'Presets',
                      items: Object.entries(PRESETS).map(([k, v]) => ({
                        value: k,
                        label: v.label,
                      })),
                    },
                    ...(Object.keys(savedPresets).length > 0
                      ? [
                          {
                            group: 'Saved',
                            items: Object.keys(savedPresets).map((n) => ({
                              value: `${SAVED_PREFIX}${n}`,
                              label: n,
                            })),
                          },
                        ]
                      : []),
                  ]}
                />
                <Tooltip label={editDoc ? 'Close choreography editor' : 'Edit choreography'}>
                  <ActionIcon
                    size="lg"
                    variant={editDoc ? 'filled' : 'light'}
                    aria-label="Edit choreography"
                    aria-pressed={editDoc !== null}
                    onClick={toggleEditor}
                  >
                    <EditIcon size={16} />
                  </ActionIcon>
                </Tooltip>
              </Group>
            </Stack>

            <Divider orientation="vertical" />

            <Stack gap={2} miw={110}>
              <Group gap={4} wrap="nowrap">
                <MetronomeIcon size={13} />
                <Text size="xs" c="dimmed">
                  Tempo: {tempo.toFixed(1)} beats/s
                </Text>
              </Group>
              <Slider
                size="xs"
                min={2}
                max={6}
                step={0.1}
                value={tempo}
                onChange={setTempo}
                label={null}
              />
            </Stack>

            <Stack gap={2} miw={110}>
              <Group gap={4} wrap="nowrap">
                <SpeedIcon size={13} />
                <Text size="xs" c="dimmed">
                  Speed: {speed.toFixed(2)}x
                </Text>
              </Group>
              <Slider
                size="xs"
                min={0.1}
                max={2}
                step={0.05}
                value={speed}
                onChange={setSpeed}
                label={null}
              />
            </Stack>
            <Tooltip label="Slow motion">
              <ActionIcon
                size="lg"
                variant={speed <= 0.25 ? 'filled' : 'light'}
                aria-label="Slow motion"
                aria-pressed={speed <= 0.25}
                onClick={() => setSpeed(0.25)}
              >
                <SlowMotionIcon size={16} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label="Very fast">
              <ActionIcon
                size="lg"
                variant={speed >= 2 ? 'filled' : 'light'}
                aria-label="Very fast"
                aria-pressed={speed >= 2}
                onClick={() => setSpeed(2)}
              >
                <VeryFastIcon size={16} />
              </ActionIcon>
            </Tooltip>

            <Stack gap={2} miw={90}>
              <Group gap={4} wrap="nowrap">
                <DwellIcon size={13} />
                <Tooltip label={DWELL_CAPPED_NOTE} multiline w={260} disabled={!dwellCapped}>
                  <Text size="xs" c="dimmed">
                    Dwell: {dwellPct.toFixed(0)}%{dwellCapped ? ' · capped' : ''}
                  </Text>
                </Tooltip>
              </Group>
              <Slider
                size="xs"
                min={0}
                max={100}
                step={1}
                value={dwellPct}
                onChange={changeDwell}
                label={null}
              />
            </Stack>
            <Tooltip label="Hot potato (short dwell)">
              <ActionIcon
                size="lg"
                variant={dwellPct <= 15 ? 'filled' : 'light'}
                aria-label="Hot potato dwell"
                aria-pressed={dwellPct <= 15}
                onClick={() => changeDwell(15)}
              >
                <HotPotatoIcon size={16} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label="Cold potato (long dwell)">
              <ActionIcon
                size="lg"
                variant={dwellPct >= 90 ? 'filled' : 'light'}
                aria-label="Cold potato dwell"
                aria-pressed={dwellPct >= 90}
                onClick={() => changeDwell(90)}
              >
                <ColdPotatoIcon size={16} />
              </ActionIcon>
            </Tooltip>

            <Popover width={280} position="bottom-end">
              <Tooltip label="Layers & view">
                <Popover.Target>
                  <ActionIcon size="lg" variant="default" aria-label="Layers & view settings">
                    <LayersIcon size={18} />
                  </ActionIcon>
                </Popover.Target>
              </Tooltip>
              <Popover.Dropdown mah="calc(100dvh - 140px)" style={{ overflowY: 'auto' }}>
                <Stack gap="sm">
                  <Title order={5}>Layers &amp; view</Title>

                  {activePreset.note ? (
                    <Text size="xs" c="dimmed" lh={1.4}>
                      {activePreset.note}
                    </Text>
                  ) : null}

                  <Stack gap={6}>
                    <Text size="xs" fw={600} tt="uppercase" c="dimmed">
                      Layers
                    </Text>
                    <Chip.Group multiple value={activeLayerKeys} onChange={handleLayersChange}>
                      <Group gap={6}>
                        <Chip value="props" size="xs">
                          Props
                        </Chip>
                        <Chip value="hands" size="xs">
                          Hands
                        </Chip>
                        <Chip value="traces" size="xs">
                          Traces
                        </Chip>
                        <Chip value="body" size="xs">
                          Body
                        </Chip>
                        <Chip value="floor" size="xs">
                          Floor
                        </Chip>
                      </Group>
                    </Chip.Group>
                    <SegmentedControl
                      size="xs"
                      value={figure}
                      onChange={(v) => setFigure(v as FigureStyle)}
                      data={FIGURE_OPTIONS}
                      aria-label="Juggler figure"
                    />
                    <Group gap="md">
                      <Switch
                        size="xs"
                        label="Follow cam"
                        checked={follow}
                        onChange={(e) => setFollow(e.currentTarget.checked)}
                      />
                      <Switch
                        size="xs"
                        label="Debug overlay"
                        checked={debug}
                        onChange={(e) => setDebug(e.currentTarget.checked)}
                      />
                    </Group>
                    <Button
                      size="xs"
                      variant="subtle"
                      onClick={() => animatorRef.current?.clearTraces()}
                      style={{ alignSelf: 'flex-start' }}
                    >
                      Clear traces
                    </Button>
                  </Stack>

                  <Divider />
                  <Text size="xs" c="dimmed" lh={1.5}>
                    Drag orbit · shift/right-drag pan · wheel/pinch zoom · double-click reset.
                  </Text>
                </Stack>
              </Popover.Dropdown>
            </Popover>

            <BeatStylesMenu
              throws={beatThrows}
              style={style}
              onStyleChange={setStyle}
              throwStyles={throwStyles}
              onThrowStylesChange={setThrowStyles}
            />

            <Popover width={280} position="bottom-end">
              <Tooltip label="Props: shapes, colors & spin">
                <Popover.Target>
                  <ActionIcon size="lg" variant="default" aria-label="Prop settings">
                    <PropColorsIcon size={18} />
                  </ActionIcon>
                </Popover.Target>
              </Tooltip>
              <Popover.Dropdown mah="calc(100dvh - 140px)" style={{ overflowY: 'auto' }}>
                <Stack gap={8}>
                  <Group justify="space-between" align="center">
                    <Title order={5}>Props</Title>
                    {Object.keys(propOverrides).length > 0 ? (
                      <Button
                        size="compact-xs"
                        variant="subtle"
                        color={neutralColor}
                        onClick={() => setPropOverrides({})}
                      >
                        Reset props
                      </Button>
                    ) : null}
                  </Group>
                  <SegmentedControl
                    size="xs"
                    fullWidth
                    value={propType}
                    onChange={(v) => setPropType(v as PropType)}
                    data={PROP_TYPES.map((t) => ({ value: t, label: PROP_LABELS[t] }))}
                  />

                  {anyType('ring') ? (
                    <Group gap={6} align="flex-end" wrap="nowrap">
                      <Select
                        size="xs"
                        label="Ring spin"
                        flex={1}
                        value={ringSpin.axis}
                        onChange={(v) => v && setRingSpin((s) => ({ ...s, axis: v as SpinAxis }))}
                        allowDeselect={false}
                        data={RING_AXIS_OPTS}
                      />
                      <Switch
                        size="xs"
                        label="Reverse"
                        pt={4}
                        checked={ringSpin.reverse}
                        disabled={ringSpin.axis === 'none'}
                        onChange={(e) =>
                          setRingSpin((s) => ({ ...s, reverse: e.currentTarget.checked }))
                        }
                      />
                    </Group>
                  ) : null}
                  {anyType('club') ? (
                    <Group gap={6} align="flex-end" wrap="nowrap">
                      <Select
                        size="xs"
                        label="Club spin"
                        flex={1}
                        value={clubSpin.axis}
                        onChange={(v) => v && setClubSpin((s) => ({ ...s, axis: v as SpinAxis }))}
                        allowDeselect={false}
                        data={CLUB_AXIS_OPTS}
                      />
                      <Switch
                        size="xs"
                        label="Reverse"
                        pt={4}
                        checked={clubSpin.reverse}
                        disabled={clubSpin.axis === 'none'}
                        onChange={(e) =>
                          setClubSpin((s) => ({ ...s, reverse: e.currentTarget.checked }))
                        }
                      />
                    </Group>
                  ) : null}

                  <Text size="xs" c="dimmed" lh={1.4}>
                    Spin follows the throw height -- a 3 is a single, a 5 a double. Each prop below
                    can be its own shape and color.
                  </Text>
                  <Stack gap={8}>
                    {propInfos.map((info, i) => {
                      const t = propTypeOf(info)
                      const spin = propSpinOf(info)
                      return (
                        <Stack key={info.id} gap={4}>
                          <Group gap={6} wrap="nowrap">
                            <Text size="xs" c="dimmed" w={48} style={{ flexShrink: 0 }}>
                              Prop {i + 1}
                            </Text>
                            <Select
                              aria-label={`Prop ${i + 1} type`}
                              size="xs"
                              w={80}
                              value={t}
                              onChange={(v) => v && setOverride(info.id, { type: v as PropType })}
                              allowDeselect={false}
                              data={PROP_TYPES.map((pt) => ({
                                value: pt,
                                label: PROP_LABELS_ONE[pt],
                              }))}
                            />
                            <ColorInput
                              size="xs"
                              flex={1}
                              format="hex"
                              value={propColorOf(info)}
                              onChange={(v) => setOverride(info.id, { color: v })}
                              swatches={animatorPropColors}
                              aria-label={`Prop ${i + 1} color`}
                            />
                          </Group>
                          {t !== 'ball' ? (
                            <Group gap={6} wrap="nowrap" pl={54}>
                              <Select
                                size="xs"
                                flex={1}
                                value={spin.axis}
                                onChange={(v) =>
                                  v &&
                                  setOverride(info.id, { spin: { ...spin, axis: v as SpinAxis } })
                                }
                                allowDeselect={false}
                                data={axisOptsFor(t)}
                                aria-label={`Prop ${i + 1} spin axis`}
                              />
                              <Switch
                                size="xs"
                                label="Rev"
                                pt={4}
                                checked={spin.reverse}
                                disabled={spin.axis === 'none'}
                                onChange={(e) =>
                                  setOverride(info.id, {
                                    spin: { ...spin, reverse: e.currentTarget.checked },
                                  })
                                }
                                aria-label={`Prop ${i + 1} reverse spin`}
                              />
                            </Group>
                          ) : null}
                        </Stack>
                      )
                    })}
                  </Stack>
                </Stack>
              </Popover.Dropdown>
            </Popover>
          </Group>
        </Paper>

        {error ? (
          <Alert
            color={dangerColor}
            title="Invalid pattern"
            style={{ maxWidth: 320, alignSelf: 'flex-start' }}
          >
            {error}
          </Alert>
        ) : null}

        {!error && problems.length > 0 && !warningsDismissed ? (
          <Alert
            color={warningColor}
            title={`Choreography warnings (${warningSummary})`}
            withCloseButton
            closeButtonLabel="Dismiss warnings"
            onClose={() => setDismissedSig(warningSig)}
            style={{ maxWidth: 360, alignSelf: 'flex-start' }}
          >
            <Stack gap={8}>
              {[...new Set(problems.map((w) => w.kind))].map((kind) => {
                const info = WARNING_INFO[kind]
                const details = problems.filter((w) => w.kind === kind)
                return (
                  <Stack key={kind} gap={2}>
                    <Text size="xs" fw={600}>
                      {info?.label ?? kind} · {details.length}
                    </Text>
                    {info ? (
                      <Text size="xs" c="dimmed" lh={1.4}>
                        {info.explain}
                      </Text>
                    ) : null}
                  </Stack>
                )
              })}
              <Text size="xs" c="dimmed" fs="italic">
                A ⚠ marker in the scene points to each reach/collision spot.
              </Text>
            </Stack>
          </Alert>
        ) : null}
      </Stack>

      <div
        ref={stageRef}
        style={{ position: 'relative', flex: 1, minHeight: 0, background: bodyColor }}
      >
        <PatternAnimator
          ref={animatorRef}
          figure={figure}
          figureUrl={AVATAR_URL}
          pattern={applied}
          preset={preset}
          dwellPct={dwellPct}
          tempo={tempo}
          speed={speed}
          styles={styles}
          playing={playing}
          layers={layers}
          prop={prop}
          palette={animatorPalette}
          follow={follow}
          overlay={false}
          background={bodyColor}
          dark={colorScheme === 'dark'}
          debug={debug}
          onError={setError}
          onWarnings={setWarnings}
          onProps={handleProps}
          choreoEdit={choreoEdit}
          onThrows={metronome ? handTick : undefined}
        />

        {editDoc ? (
          <Paper
            shadow="md"
            radius="md"
            p="xs"
            style={{ position: 'absolute', top: 12, left: 12, zIndex: 10, width: 250 }}
          >
            <Stack gap={8}>
              <Text size="xs" fw={600} tt="uppercase" c="dimmed">
                Choreography editor
              </Text>
              <Text size="xs" c="dimmed" lh={1.4}>
                Drag a control point to move it in the camera-parallel plane; orbit the camera to
                reach the other axes. Control points are translucent with a bright rim so they read
                apart from the balls; the selected one is enlarged. Faint path = empty hand.
              </Text>
              <Group gap={6}>
                {EDITOR_LEGEND.map(({ label, color }) => (
                  <Group key={label} gap={4} wrap="nowrap">
                    <span
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        background: color,
                        display: 'inline-block',
                      }}
                    />
                    <Text size="xs" c="dimmed">
                      {label}
                    </Text>
                  </Group>
                ))}
              </Group>
              {editSel && selPos ? (
                <Stack gap={4}>
                  <Text size="xs" fw={600}>
                    {pointLabel(editSel)}
                  </Text>
                  <Group gap={4} wrap="nowrap">
                    {(['x', 'y', 'z'] as const).map((axisLabel, axis) => (
                      <NumberInput
                        key={axisLabel}
                        size="xs"
                        w={78}
                        leftSection={
                          <Text size="xs" c="dimmed">
                            {axisLabel}
                          </Text>
                        }
                        value={Math.round(selPos[axis] * 10) / 10}
                        step={1}
                        onChange={(v) => setSelAxis(axis as 0 | 1 | 2, v)}
                        hideControls
                        aria-label={`Selected point ${axisLabel} (cm)`}
                      />
                    ))}
                  </Group>
                  <Group gap={6}>
                    <Button
                      size="xs"
                      variant="light"
                      leftSection={<AddIcon size={12} />}
                      onClick={() => addViaAfter(editSel)}
                    >
                      {editSel.kind === 'cat'
                        ? 'Add carry via'
                        : editSel.kind === 'thr'
                          ? 'Add empty via'
                          : 'Add point'}
                    </Button>
                    {editSel.kind === 'carryVia' || editSel.kind === 'emptyVia' ? (
                      <Button
                        size="xs"
                        variant="subtle"
                        color={dangerColor}
                        leftSection={<DeleteIcon size={12} />}
                        onClick={() => removeVia(editSel)}
                      >
                        Remove
                      </Button>
                    ) : null}
                  </Group>
                </Stack>
              ) : (
                <Text size="xs" c="dimmed">
                  Click or drag a point to select it, then add or remove via points to shape the
                  path.
                </Text>
              )}
              <Divider />
              <Group gap="xs" wrap="nowrap">
                <TextInput
                  size="xs"
                  placeholder="Preset name"
                  value={presetName}
                  onChange={(e) => setPresetName(e.currentTarget.value)}
                  onKeyDown={(e) => e.key === 'Enter' && saveCurrentPreset()}
                  flex={1}
                  aria-label="Preset name"
                />
                <Tooltip label="Save choreography to this browser">
                  <ActionIcon
                    size="lg"
                    variant="light"
                    aria-label="Save preset"
                    disabled={!presetName.trim()}
                    onClick={saveCurrentPreset}
                  >
                    <SaveIcon size={16} />
                  </ActionIcon>
                </Tooltip>
                {savedSel ? (
                  <Tooltip label={`Delete saved "${savedSel}"`}>
                    <ActionIcon
                      size="lg"
                      color={dangerColor}
                      aria-label="Delete saved preset"
                      onClick={() => deleteSavedPreset(savedSel)}
                    >
                      <DeleteIcon size={16} />
                    </ActionIcon>
                  </Tooltip>
                ) : null}
              </Group>
              <Group gap="xs">
                <CopyButton value={JSON.stringify(editDoc, null, 2)}>
                  {({ copied, copy }) => (
                    <Button size="xs" variant="light" onClick={copy}>
                      {copied ? 'Copied' : 'Copy JSON'}
                    </Button>
                  )}
                </CopyButton>
                <CopyButton value={jlHandsExport}>
                  {({ copied, copy }) => (
                    <Tooltip label="Juggling Lab hands= string, e.g. paste into jugglinglab.org's hands= field">
                      <Button
                        size="xs"
                        variant="light"
                        leftSection={<ExportIcon size={12} />}
                        onClick={copy}
                      >
                        {copied ? 'Copied' : 'JL hands'}
                      </Button>
                    </Tooltip>
                  )}
                </CopyButton>
                <Button
                  size="xs"
                  variant="subtle"
                  onClick={() => {
                    setEditSel(null)
                    setEditDoc(baseEditDoc())
                  }}
                >
                  Reset
                </Button>
              </Group>
            </Stack>
          </Paper>
        ) : null}

        <Paper
          shadow="md"
          radius="xl"
          p={4}
          style={{
            position: 'absolute',
            bottom: 16,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 10,
          }}
        >
          <Group gap={4}>
            <Tooltip label="Step back one frame">
              <ActionIcon
                size="sm"
                disabled={playing}
                aria-label="Step back one frame"
                onClick={() => animatorRef.current?.stepFrame(-1)}
              >
                <FrameBackIcon size={14} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label="Step back one beat">
              <ActionIcon
                size="lg"
                disabled={playing}
                aria-label="Step back one beat"
                onClick={() => animatorRef.current?.stepBeats(-1)}
              >
                <BeatBackIcon size={18} />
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
                disabled={playing}
                aria-label="Step forward one beat"
                onClick={() => animatorRef.current?.stepBeats(1)}
              >
                <BeatForwardIcon size={18} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label="Step forward one frame">
              <ActionIcon
                size="sm"
                disabled={playing}
                aria-label="Step forward one frame"
                onClick={() => animatorRef.current?.stepFrame(1)}
              >
                <FrameForwardIcon size={14} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label={metronome ? 'Metronome off' : 'Metronome on'}>
              <ActionIcon
                size="lg"
                variant={metronome ? 'filled' : 'subtle'}
                aria-label="Metronome"
                aria-pressed={metronome}
                onClick={() => {
                  resumeAudio()
                  setMetronome((m) => !m)
                }}
              >
                <MetronomeIcon size={18} />
              </ActionIcon>
            </Tooltip>
            <Divider orientation="vertical" />
            <Tooltip label={layers.traces ? 'Hide orbits' : 'Show orbits'}>
              <ActionIcon
                size="lg"
                variant={layers.traces ? 'filled' : 'subtle'}
                aria-label={layers.traces ? 'Hide orbits' : 'Show orbits'}
                aria-pressed={layers.traces}
                onClick={() => setLayers((prev) => ({ ...prev, traces: !prev.traces }))}
              >
                <TrailsIcon size={18} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label="Reset camera">
              <ActionIcon
                size="lg"
                aria-label="Reset camera"
                onClick={() => animatorRef.current?.resetCamera()}
              >
                <ResetCameraIcon size={18} />
              </ActionIcon>
            </Tooltip>
            {(() => {
              const cur = CAM_VIEWS.find((v) => v.value === camView) ?? CAM_VIEWS[0]
              const CamIcon = cur.Icon
              return (
                <Tooltip label={`${cur.label} · click to cycle`}>
                  <ActionIcon
                    size="lg"
                    variant={camView === 'front' ? 'subtle' : 'filled'}
                    aria-label={`Camera: ${cur.label}. Click to cycle views.`}
                    onClick={cycleCamView}
                  >
                    <CamIcon size={18} />
                  </ActionIcon>
                </Tooltip>
              )
            })()}
            <Divider orientation="vertical" />
            <Tooltip label="Snapshot (download PNG)">
              <ActionIcon size="lg" aria-label="Snapshot canvas as PNG" onClick={takeSnapshot}>
                <SnapshotIcon size={18} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label={recording ? 'Stop recording (download video)' : 'Record video'}>
              <ActionIcon
                size="lg"
                variant={recording ? 'filled' : 'subtle'}
                color={recording ? recordingColor : undefined}
                aria-label={recording ? 'Stop recording' : 'Record video'}
                aria-pressed={recording}
                onClick={toggleRecording}
              >
                {recording ? <StopIcon size={18} /> : <RecordIcon size={18} />}
              </ActionIcon>
            </Tooltip>
            <Tooltip label={isFullscreen ? 'Exit full screen' : 'Full screen'}>
              <ActionIcon
                size="lg"
                aria-label={isFullscreen ? 'Exit full screen' : 'Full screen'}
                onClick={toggleFullscreen}
              >
                {isFullscreen ? <ExitFullscreenIcon size={18} /> : <FullscreenIcon size={18} />}
              </ActionIcon>
            </Tooltip>
          </Group>
        </Paper>
      </div>
    </Flex>
  )
}
