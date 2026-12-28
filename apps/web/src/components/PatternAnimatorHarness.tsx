import { lowercaseFirst } from '../lib/translationText'
import { SiteswapPatternInput } from './SiteswapPatternInput'
import { ShortcutHint } from './ShortcutHint'
import type { SiteswapConstraints } from '../lib/siteswapCompletions'
// go-juggle animator -- dev harness
// Dev-only route mounting @gojuggle/animator-react's <PatternAnimator> with a
// persistent top toolbar (pattern/preset/tempo/speed/dwell -- the primary
// controls) plus a settings popover (layers/view -- secondary) and a bottom
// transport bar. The engine, rig and scene live in the
// @gojuggle/animator-* packages; this file only owns app chrome.

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { useQuery } from '@tanstack/react-query'
import { useLocalStorage } from '@mantine/hooks'
import { ClipComparePanel } from './ClipCompare'
import type { Clip, ClipControls } from '../hooks/useClipCompare'
import { useIsMobile } from '../hooks/useIsMobile'
import { DwellSlider, SpeedSlider, TempoSlider } from './AnimatorSliders'
import { EventTimelinePanel, type Remark } from './EventTimelinePanel'
import { pixelsOf, type GifFrames } from '../lib/clipFrames'
import { readJugglingGif } from '../lib/gifChoreo'
import { trickLabel, trickQueries } from '../api/tricks'
import { ChoreoEditorPanel } from './ChoreoEditorPanel'
import { CopyAnimation } from './CopyAnimation'
import { TrickAnimationSave } from './TrickAnimationSave'
import { symmetryOf, withMirror } from '../lib/choreoEditing'
import { throwsRepeat } from '../lib/eventTimeline'
import {
  editorHandles,
  moveHandle,
  pointId,
  withPlayedVia,
  type EventFocus,
} from '../lib/editorHandles'
import { LIBRARY_TILES, MODIFIER_ICONS, previewMotion } from '../lib/libraryTiles'
import { ChoreoRulesPanel } from './ChoreoRulesPanel'
import { MoveGrid } from './MoveGrid'
import { BeatStylesMenu } from './BeatStylesMenu'
import { useBeatThrows } from '../lib/beatThrows'
import {
  ActionIcon,
  Anchor,
  Alert,
  Button,
  Chip,
  CloseButton,
  ColorInput,
  CopyButton,
  Divider,
  Flex,
  Group,
  Drawer,
  Menu,
  Modal,
  Paper,
  Popover,
  SegmentedControl,
  Select,
  Stack,
  Switch,
  Text,
  Textarea,
  TextInput,
  Title,
  Tooltip,
  useComputedColorScheme,
} from '@mantine/core'
import {
  BallPropIcon,
  CollapseIcon,
  HelpIcon,
  CompareClipIcon,
  TimelineIcon,
  BeatBackIcon,
  BeatForwardIcon,
  ClubPropIcon,
  DeleteIcon,
  DropdownIcon,
  DwellIcon,
  EditIcon,
  ExitFullscreenIcon,
  ExportIcon,
  FrameBackIcon,
  FrameForwardIcon,
  FullscreenIcon,
  HideCardIcon,
  HideToolbarIcon,
  ShowToolbarIcon,
  MotionControlsIcon,
  LayersIcon,
  MetronomeIcon,
  PauseIcon,
  PlayIcon,
  RecordIcon,
  ResetIcon,
  RingPropIcon,
  SaveIcon,
  MoreIcon,
  SpeedIcon,
  StopIcon,
  TrailsIcon,
  UploadIcon,
  WarningIcon,
  HintIcon,
  ThrowMovesIcon,
  type Icon,
} from '../icons'
import {
  BirdViewIcon,
  FrogViewIcon,
  FrontViewIcon,
  SideViewIcon,
  JugglersViewIcon,
} from '../iconSets'
import {
  withChoreoPoint,
  PatternAnimator,
  type ChoreoEditState,
  type ChoreoPointRef,
  type PatternAnimatorRef,
  type PropInfo,
} from '@gojuggle/animator-react'
import { docOf, MODIFIERS, PRESETS, specFor, type MotionSettings } from '@gojuggle/animator-presets'
import {
  readSpin,
  choreoSlotOf,
  dwellBeatsToPct,
  withSlotTimes,
  type Sim,
  type Vec3,
  type ThrowStyle,
  type EventChoreo,
  type SimInput,
  type Rule,
  type Violation,
} from '@gojuggle/animator-core'
import { choreoToJlHands, serializeJlHands } from '@gojuggle/jif-io'
import {
  PROP_TYPES,
  defaultSpin,
  type CameraView,
  type EditorPathSpot,
  type Layers,
  type PropOverride,
  type PropStyle,
  type PropType,
  type Spin,
} from '@gojuggle/animator-three'
import { SpinPicker } from './SpinPicker'
import { useMantineBodyColor } from '../hooks/useMantineBodyColor'
import {
  ANIMATOR_DEFAULTS,
  ANIMATOR_RANGES,
  AVATAR_URL,
  choreographyChoices,
  cleanModifiers,
  animatorPropKind,
  fittingPreset,
  fromTrickAnimation,
  movementOf,
  notationKey,
  readAnimatorSettings,
  throwStylesOf,
  writeAnimatorSettings,
  type AnimatorSettings,
} from '../lib/animatorSettings'
import type { Trick, TrickAnimation } from '../api/types'
import { importJml } from '../lib/jmlImport'
import { useAnimatorChoreoUrl, useUrlState } from '../lib/urlState'
import { resumeAudio } from '../lib/beatAudio'
import { handTick } from '../lib/siteswapGame/metronome'
import { dangerColor, neutralColor, recordingColor, warningColor } from '../colors'
import { animatorPalette, animatorPropColors } from '../colors'
import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { trickHref } from '../lib/routes'
import i18next from 'i18next'
import { noun } from '../lib/noun'

// The modifiers as toggles: the transforms always, the hand poses only where
// a trick still has one (they are hand styles now, in BeatStylesMenu).
const TRANSFORMS = ['reverse', 'crossed', 'mirror']
const QUICK_PATTERNS = ['3', '42', '441', '531', '51', '97531']
// Solo patterns, sync, multiplex and polyrhythms; the props come from the pattern.
const animatorConstraints: SiteswapConstraints = { supports: ['sync', 'multiplex', 'polyrhythm'] }

/**
 * Named tricks one click away, to show what the animator can do: each a
 * Library of Juggling trick's saved animation (internal/builtin's data,
 * loaded when picked), with the props to show it in.
 */
const NAMED_TRICKS: { label: string; slug: string; siteswap: string; prop?: PropType }[] = [
  { label: 'Reverse Mills Mess', slug: '3balltricks/ReverseMillsMess', siteswap: '3' },
  { label: 'Inverted Box', slug: '3balltricks/InvertedBox', siteswap: '(4,2x)(2x,4)' },
  { label: 'Clubs: 441', slug: '3balltricks/441MillsMess', siteswap: '441', prop: 'club' },
  {
    label: "Rings: Burke's Barrage",
    slug: "3balltricks/Burke'sBarrage",
    siteswap: '423',
    prop: 'ring',
  },
]

// Prop-type menu labels (plural, reading as "the props are ___").
const PROP_LABELS: Record<PropType, string> = {
  ball: 'Balls',
  ring: 'Rings',
  club: 'Clubs',
  teapot: 'Teapots',
}
/** A move on the throws of one prop, as the prop's card adds it. */
const propMove = (prop: number, id: string): Rule => ({ select: { prop }, mods: [{ id }] })

// Each prop's shape as an icon, drawn in its color for the chips that select it.
const PROP_ICONS: Record<PropType, Icon> = {
  ball: BallPropIcon,
  ring: RingPropIcon,
  club: ClubPropIcon,
  teapot: BallPropIcon,
}
/** One prop's own settings in the props panel: its shape, color and a spin per shape. */
interface PropSettings {
  type?: PropType
  color?: string
  spins?: Partial<Record<PropType, Spin>>
}
// Per-prop type labels (singular, for the per-prop override dropdown).
const PROP_LABELS_ONE: Record<PropType, string> = {
  ball: 'Ball',
  ring: 'Ring',
  club: 'Club',
  teapot: 'Teapot',
}
const TEMPO_HINT =
  'How fast the juggler juggles, in throws per second. A higher tempo is a different, quicker juggling: lower throws, less time in the hand.'
const SPEED_HINT =
  'How fast the animation plays, like a video: slow motion or fast forward of the same juggling. The juggling itself stays as it is.'

// Fixed camera viewpoints the transport-bar button cycles through, in order.
// The icon shown is the *current* view; clicking advances to the next.
const CAM_VIEWS: { value: CameraView; label: string; Icon: typeof BirdViewIcon }[] = [
  {
    value: 'front',
    get label() {
      return i18next.t('animator.harness.frontView')
    },
    Icon: FrontViewIcon,
  },
  {
    value: 'side',
    get label() {
      return i18next.t('animator.harness.sideView')
    },
    Icon: SideViewIcon,
  },
  {
    value: 'bird',
    get label() {
      return i18next.t('animator.harness.birdViewAbove')
    },
    Icon: BirdViewIcon,
  },
  {
    value: 'frog',
    get label() {
      return i18next.t('animator.harness.frogViewBelow')
    },
    Icon: FrogViewIcon,
  },
  {
    value: 'pov',
    get label() {
      return i18next.t('animator.harness.jugglersViewLooking')
    },
    Icon: JugglersViewIcon,
  },
]

// Default color for a prop with no override: its own palette entry, as the
// scene draws it (PropStyle colorBy 'prop').
const defaultPropColor = (id: number) => animatorPropColors[id % animatorPropColors.length]

// The editor overlay's colors, as the scene draws them (animatorPalette).
const EDITOR_LEGEND: { label: string; color: string }[] = [
  {
    get label() {
      return lowercaseFirst(i18next.t('common.throw'))
    },
    color: animatorPalette.editor.thr,
  },
  {
    get label() {
      return i18next.t('animator.harness.catch')
    },
    color: animatorPalette.editor.cat,
  },
  {
    get label() {
      return i18next.t('animator.harness.carryVia')
    },
    color: animatorPalette.editor.carryVia,
  },
  {
    get label() {
      return i18next.t('animator.harness.emptyVia')
    },
    color: animatorPalette.editor.emptyVia,
  },
  {
    get label() {
      return i18next.t('animator.harness.rightHandPath')
    },
    color: animatorPalette.handPaths[0],
  },
  {
    get label() {
      return i18next.t('animator.harness.leftHandPath')
    },
    color: animatorPalette.handPaths[1],
  },
]

// Plain-language help per warning kind (see animator-core/invariants.ts). The
// scene pins a ⚠ marker at reach/collision spots; this explains what to do.
/** Why a dwell above what a short throw allows changes nothing, shown beside the dwell value. */
const DWELL_CAPPED_NOTE =
  'A catch can be held at most a quarter beat less than the throw that landed it is high, so holds after the shortest throws (1s, and 2s at a long dwell) stay shorter than this. For those, raising the dwell changes nothing. Tempo does not matter here: dwell is counted in beats.'

const WARNING_INFO: Record<string, { label: string; explain: string }> = {
  reach: {
    get label() {
      return i18next.t('animator.harness.reach')
    },
    get explain() {
      return i18next.t('animator.harness.controlPointFarther')
    },
  },
  collision: {
    get label() {
      return i18next.t('animator.harness.propsCollide')
    },
    get explain() {
      return i18next.t('animator.harness.twoBallsPass')
    },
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

/**
 * The document the editor starts from: the pattern's own movement or the
 * preset's, with the modifiers drawn into it, since the editor shows the
 * hands where they go.
 */
const deriveEditDoc = (
  preset: string,
  modifiers: string[] = [],
  choreo: EventChoreo | null = null,
): EventChoreo => movementOf({ preset, modifiers, choreo })

/** Where the pattern's own movement came from, as the choreography dropdown says it. */
type MovementFrom = 'copied' | 'edited' | 'gif' | 'jml' | 'trick' | 'link'
const MOVEMENT_FROM: Record<MovementFrom, string> = {
  edited: 'edited',
  gif: 'read from the GIF',
  jml: 'imported from JML',
  trick: 'saved with the trick',
  copied: 'copied from a trick',
  link: 'from the link',
}

// The pattern shown when the URL names none.
const DEFAULT_PATTERN = '531'

/**
 * The Library of Juggling review's hold on the animator (AnimationReview,
 * dev only): the trick it shows, its GIF to compare with, the remarks on
 * its events, and the review's own controls over the toolbar.
 */
export interface AnimatorReview {
  /** The trick to show; a new key loads it in place of the settings. */
  trick: { key: string; pattern: string; settings: AnimatorSettings; gif: string } | null
  remarks: Remark[]
  onRemarksChange: (remarks: Remark[]) => void
  /** The review's controls, above the toolbar, given what the animator plays now. */
  bar: (settings: AnimatorSettings) => ReactNode
}

export default function PatternAnimatorHarness({ review }: { review?: AnimatorReview }) {
  const { t } = useTranslation()
  const animatorRef = useRef<PatternAnimatorRef>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const colorScheme = useComputedColorScheme('dark')
  const bodyColor = useMantineBodyColor()
  const [isFullscreen, setIsFullscreen] = useState(false)
  // A phone has no room for it all: the sliders open on demand, the toolbar
  // can be put away, and the panels too wide for it are left out.
  const mobile = useIsMobile()
  const [slidersOpen, setSlidersOpen] = useState(false)
  const [toolbarOpen, setToolbarOpen] = useState(true)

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
  // dwell=65&tempo=4&speed=0.5), the format the info page's embed links here
  // with (lib/animatorSettings).
  const [applied, setApplied] = useUrlState('animatorPattern', DEFAULT_PATTERN)
  // Opened from a trick's page (?trick=<id>): its owner can save the
  // settings back to it.
  // (The review's trick has the same `trick` parameter, not a trick's id.)
  const [trickParam] = useUrlState('animatorTrick')
  const trickId = review ? '' : trickParam
  const [extraParams, setExtraParams] = useAnimatorChoreoUrl()
  const [initial] = useState(() => readAnimatorSettings(new URLSearchParams(extraParams)))
  const [modifiers, setModifiers] = useState(initial.modifiers)
  const [choreo, setChoreo] = useState(initial.choreo)
  // Where the pattern's own movement came from; null while it plays the preset's.
  const [movementFrom, setMovementFrom] = useState<MovementFrom | null>(
    initial.choreo ? 'link' : null,
  )
  const [rules, setRules] = useState(initial.rules)
  const [rulesOpen, setRulesOpen] = useState(false)
  const trickQuery = useQuery({ ...trickQueries.detail(trickId), enabled: !!trickId })
  const trick = trickQuery.data
  // The trick gives the pattern, so changing it is asked for; a trick
  // without a siteswap yet is animated with whichever is tried.
  const trickPattern = trick?.siteswap ?? ''
  const [changingPattern, setChangingPattern] = useState(false)
  const patternOpen =
    !trickPattern || changingPattern || notationKey(applied) !== notationKey(trickPattern)
  const examplesShown = !trickPattern && !trickQuery.isLoading
  // On a phone the card with the pattern and its choreography folds to one line.
  const [cardOpen, setCardOpen] = useState(true)
  const cardShown = !mobile || cardOpen
  // The pattern as typed, applied with Enter or the button.
  const [ssText, setSsText] = useState(applied)
  const [chosenPreset, setPreset] = useUrlState('animatorPreset')
  // A preset an old link names but the presets no longer have plays the default.
  const preset = chosenPreset in PRESETS ? chosenPreset : ANIMATOR_DEFAULTS.preset
  const [dwellPct, setDwellPct] = useUrlState('animatorDwell')
  const [tempo, setTempo] = useUrlState('animatorTempo')
  const [speed, setSpeed] = useUrlState('animatorSpeed')
  const [playing, setPlaying] = useState(true)
  const [metronome, setMetronome] = useState(false)
  const [layers, setLayers] = useState<Layers>({
    props: true,
    hands: true,
    // the orbits drawn in the air, off until asked for (O)
    traces: false,
    body: true,
  })
  // Debug overlays (scene-origin coordinate-axes gizmo + per-carry Bezier
  // control polygon and catch/throw velocity arrows). URL-persisted via
  // ?debug=1 so a debugging view can be shared/reloaded.
  const [debug, setDebug] = useUrlState('animatorDebug')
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
    const required = PRESETS[preset].auto?.pattern
    if (required && notationKey(required) !== notationKey(ss))
      choosePreset(ANIMATOR_DEFAULTS.preset)
    setSsText(ss)
    setApplied(ss)
  }
  // A named trick: its pattern and its saved animation, in place of all the settings.
  const applyNamedTrick = async (t: (typeof NAMED_TRICKS)[number]) => {
    const data = (
      await import('../../../../internal/builtin/data/libraryofjuggling-animation.json')
    ).default as { tricks: Record<string, TrickAnimation> }
    const s = fromTrickAnimation(data.tricks[t.slug] ?? {})
    loadTrick(t.siteswap, s)
    setPropType(t.prop ?? s.prop)
  }
  const loadTrick = (pattern: string, s: AnimatorSettings) => {
    loadMovement(pattern, s)
    setPropType(s.prop)
    setSpins(s.spin ? { [s.prop]: s.spin } : {})
  }
  // A pattern and how it is juggled, leaving what it is juggled with as it is.
  const loadMovement = (pattern: string, s: AnimatorSettings) => {
    applyPattern(pattern)
    setSavedSel(null)
    setEditSel(null)
    setEditDoc(null)
    setPreset(s.preset)
    setChoreo(s.choreo)
    setMovementFrom(s.choreo ? 'trick' : null)
    setModifiers(s.modifiers)
    setRules(s.rules)
    setDwellPct(s.dwellPct)
    setTempo(s.tempo)
    setStyle(s.style)
    setThrowStyles(s.throwStyles)
  }
  // How another trick is animated, on the pattern shown.
  const copyAnimation = (from: Trick) => {
    const s = fromTrickAnimation(from.animation, from.prop)
    loadMovement(applied, { ...s, preset: fittingPreset(s.preset, applied) })
    if (s.choreo) setMovementFrom('copied')
    // one typed and not applied yet stays to be applied
    setSsText(ssText)
  }
  const changeDwell = (v: number) => {
    resetCamView()
    setDwellPct(v)
  }
  // Prop appearance. The global default shape is URL-persisted (a small
  // shareable enum), and so is that shape's spin, which a trick saves too; the
  // other shapes' spins and the per-prop overrides stay in-memory. The
  // per-prop rows are driven by `propInfos`, which the animator reports for
  // the current pattern (so we show exactly one row per prop).
  const [propType, setPropType] = useUrlState('animatorProp')
  const [spins, setSpins] = useState<Partial<Record<PropType, Spin>>>(() =>
    initial.spin ? { [propType]: initial.spin } : {},
  )
  // The shape's own spin as the settings keep it: null for its default.
  const pickedSpin = spins[propType]
  const spinSetting = useMemo(() => {
    const spin = readSpin(pickedSpin)
    return JSON.stringify(spin) === JSON.stringify(readSpin(defaultSpin(propType))) ? null : spin
  }, [pickedSpin, propType])
  // A prop's own shape and color, and a spin for each shape it is given: one
  // set for it as a ring is not a club's.
  const [propOverrides, setPropOverrides] = useState<Record<number, PropSettings>>({})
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
      spins,
      colors: animatorPropColors,
      // a color of its own for each prop, so a prop can be told by its color (and picked by it)
      colorBy: 'prop',
      overrides: Object.fromEntries(
        Object.entries(propOverrides).map(([id, { type, color, spins: own }]) => [
          id,
          { type, color, spin: own?.[type ?? propType] } satisfies PropOverride,
        ]),
      ),
    }),
    [propType, spins, propOverrides],
  )
  // The prop picked in the scene or from the chips over it, by id: its path
  // shown, its look and the moves on its throws in a card. A new pattern
  // without it clears it.
  const [selectedProp, setSelectedProp] = useState<number | null>(null)
  // The props' own shape stands for all of them on the chip that opens their settings.
  const PropIcon = PROP_ICONS[propType]
  // The props panel open on all the props at once (a prop selected opens it on that prop).
  const [allPropsOpen, setAllPropsOpen] = useState(false)
  // Whether any prop setting differs from the defaults, for the panel's reset.
  const propsChanged =
    propType !== ANIMATOR_DEFAULTS.prop ||
    Object.keys(spins).length > 0 ||
    Object.keys(propOverrides).length > 0
  const resetProps = () => {
    setPropType(ANIMATOR_DEFAULTS.prop)
    setSpins({})
    setPropOverrides({})
  }
  const handleProps = useCallback((infos: PropInfo[]) => {
    setPropInfos(infos)
    setSelectedProp((id) => (infos.some((info) => info.id === id) ? id : null))
  }, [])
  const selectedInfo = propInfos.find((info) => info.id === selectedProp)
  // The rules that apply a move to the selected prop's throws, with their index in `rules`.
  const selectedPropMoves = rules.flatMap((rule, i) =>
    selectedProp !== null && rule.select.prop === selectedProp && rule.mods?.length === 1
      ? [{ i, id: rule.mods[0].id }]
      : [],
  )
  // The prop the move picker adds a move on, or null while it is closed: a
  // move picked there goes straight on the prop's throws, and is edited in
  // the moves drawer from the prop's card.
  const [pickingFor, setPickingFor] = useState<number | null>(null)
  // Effective (possibly overridden) type/color for one prop, for the UI.
  const propTypeOf = (info: PropInfo): PropType => propOverrides[info.id]?.type ?? propType
  const propColorOf = (info: PropInfo): string =>
    propOverrides[info.id]?.color ?? defaultPropColor(info.id)
  const setOverride = (id: number, patch: Omit<PropSettings, 'spins'>) =>
    setPropOverrides((cur) => ({ ...cur, [id]: { ...cur[id], ...patch } }))
  const setPropSpin = (id: number, type: PropType, spin: Spin) =>
    setPropOverrides((cur) => ({
      ...cur,
      [id]: { ...cur[id], spins: { ...cur[id]?.spins, [type]: spin } },
    }))
  // Which spin-style pickers to show: only for prop types actually on screen.
  const anyType = (t: PropType) => propInfos.some((info) => propTypeOf(info) === t)
  // A type's spin: the one picked for it, else its default (none for a ball).
  const spinOf = (t: PropType): Spin | undefined => spins[t] ?? defaultSpin(t)
  // Effective spin for a prop: its own override, else its type's.
  const propSpinOf = (info: PropInfo): Spin | undefined =>
    propOverrides[info.id]?.spins?.[propTypeOf(info)] ?? spinOf(propTypeOf(info))
  // The props panel's shape picker, for all the props or one of them.
  const shapePicker = (value: PropType, onChange: (t: PropType) => void, label: string) => (
    <SegmentedControl
      size="xs"
      fullWidth
      aria-label={label}
      value={value}
      onChange={(v) => onChange(v as PropType)}
      data={PROP_TYPES.map((pt) => {
        const Icon = PROP_ICONS[pt]
        return {
          value: pt,
          label: (
            <Group gap={4} wrap="nowrap" justify="center">
              <Icon size={14} />
              {PROP_LABELS[pt]}
            </Group>
          ),
        }
      })}
    />
  )
  // One prop's shape, color and spin, in the props panel opened on it.
  const propEditor = (info: PropInfo) => {
    const n = info.id + 1
    const type = propTypeOf(info)
    const spin = propSpinOf(info)
    return (
      <Stack gap={8}>
        {shapePicker(
          type,
          (pt) => setOverride(info.id, { type: pt }),
          t('animator.harness.propType', { i: n }),
        )}
        <ColorInput
          size="xs"
          format="hex"
          value={propColorOf(info)}
          onChange={(v) => setOverride(info.id, { color: v })}
          swatches={animatorPropColors}
          aria-label={t('animator.harness.propColor', { i: n })}
        />
        {spin ? (
          <SpinPicker
            type={type}
            value={spin}
            name={t('animator.harness.propNumber', { i: n })}
            onChange={(s) => setPropSpin(info.id, type, s)}
          />
        ) : null}
      </Stack>
    )
  }
  // All the props' shape, and the spin of each prop type on stage.
  const allPropsEditor = (
    <Stack gap={8}>
      {shapePicker(propType, setPropType, t('animator.harness.propShape'))}
      {PROP_TYPES.map((pt) => {
        const spin = spinOf(pt)
        return spin && anyType(pt) ? (
          <SpinPicker
            key={pt}
            type={pt}
            value={spin}
            name={PROP_LABELS_ONE[pt]}
            onChange={(s) => setSpins((cur) => ({ ...cur, [pt]: s }))}
          />
        ) : null
      })}
    </Stack>
  )
  const [error, setError] = useState<string | null>(null)
  const [warnings, setWarnings] = useState<Violation[]>([])
  // Dismissible warnings: the close button records the current warning
  // signature as dismissed; the alert stays hidden until a fresh build produces
  // a different set of warnings, which no longer matches and re-shows it.
  // Reach and collision warnings are problems with the choreography; a dwell
  // held short is only how the dwell setting works (see dwellCapped below).
  const problems = useMemo(() => warnings.filter((w) => w.kind !== 'dwell-clamped'), [warnings])
  // Video recording: a MediaRecorder driven off the animator's live canvas.
  const [recording, setRecording] = useState(false)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const recChunksRef = useRef<Blob[]>([])
  useEffect(() => () => recorderRef.current?.stop(), [])
  // Choreography editor (dev tool): the editable EventChoreo document
  // (null = editor off) and the last-touched control point for the numeric
  // readout. Not URL-persisted -- the doc is too big for a query param.
  const [editDoc, setEditDoc] = useState<EventChoreo | null>(null)
  // The editor's panel folded to its title, to see the stage while dragging points.
  const [editorCollapsed, setEditorCollapsed] = useState(false)
  // The grid points snap to while editing, its cell in cm (0: none).
  const [grid, setGrid] = useLocalStorage({ key: 'animator-grid', defaultValue: 5 })
  const [editSel, setEditSel] = useState<ChoreoPointRef | null>(null)
  // Named choreographies saved to localStorage, and which one (if any) is
  // currently loaded into the editor.
  const [savedPresets, setSavedPresets] = useState<Record<string, EventChoreo>>(loadSavedPresets)
  const [savedSel, setSavedSel] = useState<string | null>(null)
  const [presetName, setPresetName] = useState('')

  // Keeping the hands symmetric while editing (on by default where the
  // pattern and its movement are, null until the user says otherwise), and
  // the pattern's full period and throws, for points for each event and the
  // symmetric edits (ChoreoEditorPanel).
  const [mirror, setMirror] = useState<boolean | null>(null)
  const [simInput, setSimInput] = useState<SimInput>()
  // The timeline folded to the beats the holds repeat in (its Unfold button),
  // which is also what "points for each event" spreads the movement over.
  const [timelineUnfolded, setTimelineUnfolded] = useLocalStorage({
    key: 'animator-timeline-unfolded',
    defaultValue: false,
  })
  const fullPeriod = simInput && !timelineUnfolded ? throwsRepeat(simInput) : simInput?.fullPeriod
  const patternThrows = simInput?.throws
  const symmetry = symmetryOf(editDoc, patternThrows, mirror)
  // The sim the animator built, for the timeline; the hands' period and a
  // count of builds, for the clip to put a rebuilt animation back in step.
  const [sim, setSim] = useState<Sim | null>(null)
  const [pathBeats, setPathBeats] = useState<number | null>(null)
  const [builds, setBuilds] = useState(0)
  const handleWarnings = useCallback((w: Violation[]) => {
    setWarnings(w)
    setPathBeats(animatorRef.current?.timing()?.pathBeats ?? null)
    setBuilds((b) => b + 1)
  }, [])
  const beatNow = useCallback(() => animatorRef.current?.timing()?.beat ?? null, [])
  const handleEditChange = useCallback(
    (next: EventChoreo, changed: ChoreoPointRef) => {
      setEditDoc(withMirror(next, changed, symmetry.on, symmetry.shift))
      setEditSel(changed)
    },
    [symmetry.on, symmetry.shift],
  )
  // The doc a fresh/reset editor should show: a loaded saved preset if one is
  // active, otherwise the pattern's own movement or the code preset, with
  // the modifiers drawn in.
  const baseEditDoc = useCallback(
    () =>
      savedSel && savedPresets[savedSel]
        ? savedPresets[savedSel]
        : deriveEditDoc(preset, modifiers, choreo),
    [savedSel, savedPresets, preset, modifiers, choreo],
  )
  // Opening the editor takes the modifiers into its document; closing it
  // keeps what was edited as the pattern's own movement.
  const toggleEditor = () => {
    setEditSel(null)
    setJmlNote(null)
    if (editDoc) {
      setChoreo(editDoc)
      setEditDoc(null)
    } else {
      setEditDoc(baseEditDoc())
      setEditorCollapsed(mobile) // it would cover the points
      setModifiers([])
      setMovementFrom((from) => from ?? 'edited')
    }
  }

  // ── save / load / delete named choreographies ──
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

  // ── import a Juggling Lab JML pattern into the editor ──
  // The pasted text, why it could not be read, and, after an import whose
  // throws land off the beats, a note saying so.
  const [jmlOpen, setJmlOpen] = useState(false)
  const [jmlText, setJmlText] = useState('')
  const [jmlError, setJmlError] = useState<string | null>(null)
  const [jmlNote, setJmlNote] = useState<string | null>(null)
  const importJmlText = () => {
    let imported
    try {
      imported = importJml(jmlText, applied)
    } catch (err) {
      setJmlError((err as Error).message)
      return
    }
    applyPattern(imported.pattern)
    setTempo(imported.tempo)
    setDwellPct(imported.dwellPct)
    setModifiers([])
    setSavedSel(null)
    setEditSel(null)
    setEditDoc(imported.doc)
    setMovementFrom('jml')
    setPresetName(imported.title ?? '')
    setJmlNote(
      imported.offBeat
        ? `Its throws land off the beats of ${imported.pattern}: the pattern was edited by hand, or is another siteswap.`
        : null,
    )
    setJmlOpen(false)
    setJmlText('')
    setJmlError(null)
  }

  // JugglingLab `hands=` string for the current doc, empty when no editor.
  const jlHandsExport = useMemo(
    () => (editDoc ? serializeJlHands(choreoToJlHands(editDoc)) : ''),
    [editDoc],
  )

  // What the page animates, as the URL, the trick bar and a save keep it:
  // an open editor's document is the pattern's own movement.
  const settings = useMemo<AnimatorSettings>(
    () => ({
      preset,
      modifiers,
      choreo: editDoc ?? choreo,
      dwellPct,
      tempo,
      speed,
      prop: propType,
      spin: spinSetting,
      style,
      throwStyles,
      rules,
    }),
    [
      preset,
      modifiers,
      editDoc,
      choreo,
      dwellPct,
      tempo,
      speed,
      propType,
      spinSetting,
      style,
      throwStyles,
      rules,
    ],
  )

  useEffect(() => {
    const params = new URLSearchParams()
    writeAnimatorSettings(params, settings)
    void setExtraParams({
      mods: params.get('mods'),
      choreo: params.get('choreo'),
      multiplex: params.get('multiplex'),
      throw: params.get('throw'),
      catch: params.get('catch'),
      throws: params.get('throws'),
      rules: params.get('rules'),
      spin: params.get('spin'),
    })
  }, [settings, setExtraParams])

  // The expert panels, one step away on the transport bar: the events on a
  // timeline under the stage, and a clip beside it on one clock.
  const [timelineSaved, setTimelineOn] = useLocalStorage({
    key: 'animator-timeline',
    defaultValue: false,
  })
  const [compareSaved, setCompareOn] = useLocalStorage({
    key: 'animator-compare',
    defaultValue: false,
  })
  const timelineOn = timelineSaved && !mobile
  const compareOn = compareSaved && !mobile
  const [clip, setClip] = useState<Clip | null>(null)
  const clipRef = useRef<ClipControls>(null)
  const [clipPlaying, setClipPlaying] = useState(false)
  // A clip shown drives the animator: the play button and the steps are both's.
  const clipDrives = compareOn && clip !== null
  const showTimeline = timelineOn && sim !== null && simInput !== undefined
  // The stage changes width: frame the camera on the pattern again once it has.
  useEffect(() => {
    const raf = requestAnimationFrame(() => animatorRef.current?.resetCamera())
    return () => cancelAnimationFrame(raf)
  }, [compareOn])
  // A rule hovered in the moves drawer, whose events the timeline lights, and how many.
  const [hoveredRule, setHoveredRule] = useState<number | null>(null)
  const [touches, setTouches] = useState<{ rule: number; count: number } | null>(null)
  // A move opened from its icon on the timeline, outlined in the moves panel.
  const [focusedRule, setFocusedRule] = useState<number | null>(null)
  // The movement as the animator plays it, for the timeline to say what set each value.
  const motion = useMemo<MotionSettings>(
    () =>
      editDoc
        ? { choreo: editDoc, styles, rules }
        : { preset, choreo: choreo ?? undefined, modifiers, styles, rules },
    [editDoc, styles, rules, preset, choreo, modifiers],
  )

  // The editor's handles where the animation has the points (editorHandles):
  // a move's own catch or way among them, each changing what set it. A hold
  // picked on the timeline shows that event's alone.
  // (for the pattern it was picked on)
  const [focusPicked, setEventFocus] = useState<(EventFocus & { pattern: string }) | null>(null)
  const eventFocus = focusPicked?.pattern === applied ? focusPicked : null
  // The prop of the hold picked on the timeline, highlighted on the stage
  // (the stretch of its path that hold is drawn, the others faded) without
  // opening its card; a prop picked on the stage comes first. Not past the pattern it was picked on.
  const [timelineProp, setTimelineProp] = useState<{
    id: number
    pattern: string
    /** The stretch of its path the hold is, in sim beats. */
    span: [number, number]
  } | null>(null)
  const shownTimelineProp = timelineProp?.pattern === applied ? timelineProp : null
  const [handleSel, setHandleSel] = useState<string | null>(null)
  const edited = useMemo(() => {
    if (!editDoc || !simInput) return null
    const spec = specFor(simInput, motion)
    const docRules = docOf(motion, simInput.fullPeriod).rules.length
    return {
      spec,
      handles: editorHandles(editDoc, spec, simInput, rules, docRules, eventFocus),
    }
  }, [editDoc, simInput, motion, rules, eventFocus])
  const selectedHandle = edited?.handles.find((h) => h.id === handleSel)
  const moveEditHandle = useCallback(
    (id: string, pos: Vec3) => {
      const h = edited?.handles.find((x) => x.id === id)
      if (!h || !editDoc) return
      setHandleSel(id)
      const next = moveHandle(h, pos, editDoc, rules, withChoreoPoint)
      if ('rules' in next) {
        setEditSel(null)
        setRules(next.rules)
      } else handleEditChange(next.doc, next.ref)
    },
    [edited, editDoc, rules, handleEditChange],
  )
  // A click on a hand path: a point there, on the way of the event it is on
  // (all the events sharing its slot, or that event alone with points for
  // each event), where the animation passes, between the points it falls between.
  const handleEditAdd = useCallback(
    (spot: EditorPathSpot) => {
      if (!editDoc || !simInput || !edited) return
      const slot = choreoSlotOf(editDoc, simInput, spot.hand, spot.beat)
      const slots = editDoc.events[spot.hand]
      const e = slots[slot]
      const playedAll = edited.spec.events[spot.hand]
      const i = playedAll.findIndex(
        (x) =>
          (((x.beat - spot.beat) % edited.spec.cycle) + edited.spec.cycle) % edited.spec.cycle ===
          0,
      )
      if (!e || i < 0) return
      const p = playedAll[i]
      const carry = spot.part === 'carryVia'
      const ends = carry
        ? { from: e.cat, to: e.thr }
        : { from: e.thr, to: slots[(slot + 1) % slots.length].cat }
      const played = carry
        ? { from: p.cat, to: p.thr }
        : { from: p.thr, to: playedAll[(i + 1) % playedAll.length].cat }
      // on the grid, or to the centimetre as Simplify leaves points
      const step = grid > 0 ? grid : 1
      const pos = spot.pos.map((c) => Math.round(c / step) * step) as Vec3
      // the others keep their times, so only the added point changes the motion
      const timed = withSlotTimes(slots)
      const timesKey = carry ? 'carryT' : 'emptyT'
      const { index, vias, times } = withPlayedVia(
        pos,
        spot.t,
        e[spot.part],
        timed[slot][timesKey] ?? [],
        ends,
        played,
      )
      const ref: ChoreoPointRef = { hand: spot.hand, slot, kind: spot.part, index }
      handleEditChange(
        {
          ...editDoc,
          events: editDoc.events.map((hs, h) =>
            h !== spot.hand
              ? hs
              : timed.map((x, k) =>
                  k === slot ? { ...x, [spot.part]: vias, [timesKey]: times } : x,
                ),
          ),
        },
        ref,
      )
      setHandleSel(pointId(ref))
    },
    [editDoc, simInput, edited, handleEditChange, grid],
  )
  const choreoEdit = useMemo<ChoreoEditState | undefined>(
    () =>
      editDoc
        ? {
            doc: editDoc,
            selected: editSel,
            onChange: handleEditChange,
            onAdd: handleEditAdd,
            grid,
            ...(edited && {
              handles: {
                points: edited.handles.map(({ id, kind, hand, pos }) => ({ id, kind, hand, pos })),
                selectedId: handleSel,
                onMove: moveEditHandle,
              },
            }),
          }
        : undefined,
    [editDoc, editSel, handleEditChange, handleEditAdd, grid, edited, handleSel, moveEditHandle],
  )
  // The movement read from a GIF of the pattern, into the editor to correct.
  const readClipMovement = (gif: GifFrames) => {
    const delays = [...gif.delays].sort((a, b) => a - b)
    const read = readJugglingGif(
      gif.frames.map(pixelsOf),
      delays[Math.floor(delays.length / 2)] / 1000,
      applied,
    )
    const { min, max } = ANIMATOR_RANGES.tempo
    setModifiers([])
    setDwellPct(read.dwellPct)
    setTempo(Math.min(max, Math.max(min, read.tempo)))
    setSavedSel(null)
    setEditSel(null)
    setEditDoc(read.doc)
    setMovementFrom('gif')
    setJmlNote(
      `Read from the GIF: ${read.balls} balls, ${read.tempo} beats a second (the GIF plays ` +
        `${read.slowdown} times slower). ` +
        (read.offBeat
          ? `Its throws land off the beats of ${applied}: the wrong siteswap, or a misread. `
          : '') +
        "A GIF doesn't show depth or the empty hand's way between a throw and the next catch.",
    )
  }

  // The review's trick, loaded whenever it changes (its key).
  const reviewKey = review?.trick?.key
  useEffect(() => {
    const trick = review?.trick
    if (!trick) return
    loadTrick(trick.pattern, trick.settings)
    setPropType(trick.settings.prop)
    // eslint-disable-next-line react/exhaustive-deps -- once per trick
  }, [reviewKey])

  const previewRules = useCallback(
    (next: Rule[]) =>
      simInput
        ? previewMotion(
            simInput,
            {
              preset,
              choreo: editDoc ?? choreo ?? undefined,
              modifiers,
              styles,
              rules: next,
            },
            dwellPct,
            tempo,
          )
        : null,
    [simInput, preset, editDoc, choreo, modifiers, styles, dwellPct, tempo],
  )
  // the move picker's tiles: the animation with the move on the prop's throws
  const previewPropMove = useCallback(
    (id: string | null) =>
      pickingFor === null
        ? null
        : previewRules(id === null ? rules : [...rules, propMove(pickingFor, id)]),
    [previewRules, rules, pickingFor],
  )

  const choices = useMemo(() => choreographyChoices(), [])
  const choosePreset = (key: string) => {
    const auto = PRESETS[key].auto
    if (auto?.pattern) {
      // Start the trick with its own timing and without the previous trick's
      // moves or per-throw styles. Keep the viewer's props and playback speed.
      loadMovement(auto.pattern, fromTrickAnimation({ preset: key }))
      return
    }
    resetCamView()
    setSavedSel(null)
    setPreset(key)
    setChoreo(null)
    setMovementFrom(null)
    if (auto?.dwell !== undefined) setDwellPct(dwellBeatsToPct(auto.dwell))
    if (auto?.tempo !== undefined) setTempo(auto.tempo)
    // an open editor re-derives from the new preset, discarding edits --
    // the doc's slot layout only makes sense for the preset it came from
    setEditSel(null)
    setEditDoc((cur) => (cur ? deriveEditDoc(key, modifiers) : cur))
  }

  const activeLayerKeys = (Object.keys(layers) as (keyof Layers)[]).filter((k) => layers[k])
  const handleLayersChange = (keys: string[]) => {
    const next = { ...layers }
    for (const k of Object.keys(next) as (keyof Layers)[]) next[k] = keys.includes(k)
    setLayers(next)
  }

  const activePreset = PRESETS[preset]
  // The pattern plays a movement of its own, not the preset's (a saved one names itself).
  const ownMovement = (editDoc ?? choreo) !== null && !savedSel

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

  // ── video recording ──
  // A stem for downloaded files, tagged with the current pattern + preset.
  const captureStem = () => `juggle-${applied}-${preset}`.replace(/[^\w.-]+/g, '_')
  const downloadUrl = (url: string, name: string) => {
    const a = document.createElement('a')
    a.href = url
    a.download = name
    a.click()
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
  const toggleMetronome = () => {
    resumeAudio()
    setMetronome((m) => !m)
  }
  const toggleOrbits = () => setLayers((prev) => ({ ...prev, traces: !prev.traces }))
  // Stepping pauses first, so a step lands where it says, as a video player's does.
  const stepFrame = (dir: 1 | -1) => {
    setPlaying(false)
    animatorRef.current?.stepFrame(dir)
  }
  const stepBeat = (dir: 1 | -1) => {
    if (clipDrives) {
      clipRef.current?.seekBeat((animatorRef.current?.timing()?.beat ?? 0) + dir)
      return
    }
    setPlaying(false)
    animatorRef.current?.stepBeats(dir)
  }
  // with a clip shown, its frames and its clock
  const stepAnyFrame = (dir: 1 | -1) => (clipDrives ? clipRef.current?.step(dir) : stepFrame(dir))
  const isPlaying = clipDrives ? clipPlaying : playing
  const togglePlay = () => (clipDrives ? clipRef.current?.togglePlay() : setPlaying((p) => !p))
  // Keyboard shortcuts, as a video player has them: space or K plays and
  // pauses, J and L step a beat, comma and full stop a frame, [ and ] slow
  // down and speed up; M, O, V, R and F for the toolbar's other buttons.
  // Not while a field has the keys.
  const keys = useRef({
    toggleRecording,
    toggleFullscreen,
    cycleCamView,
    togglePlay,
    stepBeat,
    stepAnyFrame,
  })
  useEffect(() => {
    keys.current = {
      toggleRecording,
      toggleFullscreen,
      cycleCamView,
      togglePlay,
      stepBeat,
      stepAnyFrame,
    }
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const el = e.target instanceof Element ? e.target : null
      if (el?.closest('input, textarea, select, [contenteditable="true"], [role="slider"]')) return
      const k = keys.current
      // a step of the speed slider's doubling scale: a quarter of a doubling
      const faster = (by: number) => (v: number) =>
        Math.min(
          ANIMATOR_RANGES.speed.max,
          Math.max(ANIMATOR_RANGES.speed.min, Math.round(v * 2 ** by * 100) / 100),
        )
      const act: Record<string, () => void> = {
        ' ': () => k.togglePlay(),
        k: () => k.togglePlay(),
        j: () => k.stepBeat(-1),
        l: () => k.stepBeat(1),
        ',': () => k.stepAnyFrame(-1),
        '.': () => k.stepAnyFrame(1),
        '[': () => setSpeed(faster(-0.25)),
        ']': () => setSpeed(faster(0.25)),
        m: toggleMetronome,
        o: toggleOrbits,
        v: () => k.cycleCamView(),
        r: () => k.toggleRecording(),
        f: () => k.toggleFullscreen(),
        escape: () => setSelectedProp(null),
      }
      const run = act[e.key.toLowerCase()]
      if (!run) return
      e.preventDefault()
      run()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // the handlers read state through setters and keys.current
  }, [setSpeed])

  const layersMenu = (
    <Popover width={280} position="bottom-end">
      <Tooltip label={t('common.layersView')}>
        <Popover.Target>
          <ActionIcon
            size="lg"
            variant="default"
            aria-label={t('animator.harness.layersViewSettings')}
          >
            <LayersIcon size={18} />
          </ActionIcon>
        </Popover.Target>
      </Tooltip>
      <Popover.Dropdown mah="calc(100dvh - 140px)" style={{ overflowY: 'auto' }}>
        <Stack gap="sm">
          <Title order={5}>{t('common.layersView')}</Title>

          {activePreset.note ? (
            <Text size="xs" c="dimmed" lh={1.4}>
              {activePreset.note}
            </Text>
          ) : null}

          <Stack gap={6}>
            <Text size="xs" fw={600} tt="uppercase" c="dimmed">
              {t('animator.harness.layers')}
            </Text>
            <Chip.Group multiple value={activeLayerKeys} onChange={handleLayersChange}>
              <Group gap={6}>
                <Chip value="props" size="xs">
                  {noun('prop', 2, 'title')}
                </Chip>
                <Chip value="hands" size="xs">
                  {noun('hand', 2, 'title')}
                </Chip>
                <Chip value="traces" size="xs">
                  {t('animator.harness.traces')}
                </Chip>
                <Chip value="body" size="xs">
                  {t('animator.harness.body')}
                </Chip>
              </Group>
            </Chip.Group>
            <Switch
              size="xs"
              label={t('animator.harness.debugOverlay')}
              checked={debug}
              onChange={(e) => setDebug(e.currentTarget.checked)}
            />
            <Button
              size="xs"
              variant="subtle"
              onClick={() => animatorRef.current?.clearTraces()}
              style={{ alignSelf: 'flex-start' }}
            >
              {t('animator.harness.clearTraces')}
            </Button>
          </Stack>

          <Divider />
          <Text size="xs" c="dimmed" lh={1.5}>
            {t('animator.harness.dragOrbitShift')}
          </Text>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )

  const cardLabel = cardOpen
    ? t('animator.harness.hidePatternCard')
    : t('animator.harness.showPatternCard')

  return (
    // dvh, not vh: on a phone 100vh counts the space behind the browser's
    // address bar, so the canvas would run past the bottom of the screen.
    // On a phone it starts closer to the header than other pages do.
    <Flex
      direction="column"
      h={{ base: 'calc(100dvh - 96px + var(--mantine-spacing-xs))', sm: 'calc(100dvh - 96px)' }}
      mt={{ base: 'calc(-1 * var(--mantine-spacing-xs))', sm: 0 }}
    >
      {/* Normal document flow, not floated over the canvas: the toolbar can
          wrap to 2+ lines and grow when a warning/error alert appears, so it
          must claim real layout height -- overlaying it on the canvas (as
          an earlier gear icon + corner alerts did) hides whatever
          the toolbar covers, which clipped tall throws' apexes (531's peak
          sat right behind the toolbar). The canvas area below gets the
          remaining flex space and resizes live via mount.ts's
          ResizeObserver. */}
      <Stack gap="xs" p={{ base: 0, sm: 'xs' }} pb="xs">
        {review ? review.bar(settings) : null}
        <Paper shadow="md" radius="md" p="xs">
          <Group gap="md" wrap="wrap" align="flex-end">
            <Stack gap={4} w={{ base: '100%', sm: 'auto' }}>
              <Group gap="xs" wrap="nowrap" justify="space-between">
                <Group gap={6} miw={0} wrap="nowrap">
                  {trick ? (
                    <Text size="sm">
                      <Trans
                        i18nKey="practice.animationBar.animating"
                        values={{ trick: trickLabel(trick, animatorPropKind(propType)) }}
                        components={{
                          trick: (
                            <Anchor
                              component={Link}
                              to={trickHref(
                                trick.id,
                                undefined,
                                trick.prop ? undefined : animatorPropKind(propType),
                              )}
                            >
                              {trickLabel(trick, animatorPropKind(propType))}
                            </Anchor>
                          ),
                        }}
                      />
                    </Text>
                  ) : (
                    <Text size="xs" fw={600} tt="uppercase" c="dimmed">
                      {t('common.siteswapPattern')}
                    </Text>
                  )}
                  {patternOpen && cardShown ? null : (
                    <Text size="sm" ff="monospace" fw={600}>
                      {applied}
                    </Text>
                  )}
                  {patternOpen ? null : (
                    <Tooltip label={t('practice.animationBar.changeSiteswap')}>
                      <ActionIcon
                        size="sm"
                        aria-label={t('practice.animationBar.changeSiteswap')}
                        onClick={() => {
                          setChangingPattern(true)
                          setCardOpen(true)
                        }}
                      >
                        <EditIcon size={14} />
                      </ActionIcon>
                    </Tooltip>
                  )}
                </Group>
                <Group gap={4} wrap="nowrap" hiddenFrom="sm">
                  {cardShown ? (
                    <Tooltip label={t('animator.harness.motionControls')}>
                      <ActionIcon
                        size="lg"
                        variant={slidersOpen ? 'filled' : 'default'}
                        aria-label={t('animator.harness.motionControls')}
                        aria-expanded={slidersOpen}
                        onClick={() => setSlidersOpen((open) => !open)}
                      >
                        <MotionControlsIcon size={18} />
                      </ActionIcon>
                    </Tooltip>
                  ) : null}
                  <Tooltip label={cardLabel}>
                    <ActionIcon
                      size="lg"
                      aria-label={cardLabel}
                      aria-expanded={cardOpen}
                      onClick={() => setCardOpen((open) => !open)}
                    >
                      {cardOpen ? <HideCardIcon size={18} /> : <DropdownIcon size={18} />}
                    </ActionIcon>
                  </Tooltip>
                </Group>
              </Group>
              {patternOpen && cardShown ? (
                <Group gap="xs" wrap="nowrap">
                  <SiteswapPatternInput
                    value={ssText}
                    onChange={setSsText}
                    constraints={animatorConstraints}
                    inputProps={{
                      label: undefined,
                      'aria-label': t('common.siteswapPattern'),
                      size: 'xs',
                      w: { base: '100%', sm: 180 },
                      miw: 0,
                      onKeyDown: (e) => {
                        if (e.key === 'Enter') applyPattern(ssText)
                      },
                    }}
                  />
                  <Button size="xs" flex="none" onClick={() => applyPattern(ssText)}>
                    {t('animator.harness.apply')}
                  </Button>
                </Group>
              ) : null}
              {trickPattern && patternOpen && cardShown ? (
                <Group gap={6} maw={{ sm: 320 }}>
                  <Text size="xs" c={warningColor}>
                    {t('practice.animationBar.otherSiteswap', { siteswap: trickPattern })}
                  </Text>
                  <Button
                    size="compact-xs"
                    variant="light"
                    leftSection={<ResetIcon size={12} />}
                    onClick={() => {
                      applyPattern(trickPattern)
                      setChangingPattern(false)
                    }}
                  >
                    {t('practice.animationBar.backToSiteswap', { siteswap: trickPattern })}
                  </Button>
                </Group>
              ) : null}
              {trick?.owned && cardShown ? (
                <TrickAnimationSave trick={trick} settings={settings} />
              ) : null}
            </Stack>

            {examplesShown && cardShown ? (
              <>
                <Chip.Group
                  value={applied}
                  onChange={(v) => {
                    if (typeof v !== 'string') return
                    applyPattern(v)
                  }}
                >
                  <Group gap={6} visibleFrom="sm">
                    {QUICK_PATTERNS.map((p) => (
                      <Chip key={p} value={p} size="xs">
                        {p}
                      </Chip>
                    ))}
                  </Group>
                </Chip.Group>
                <Group gap={6}>
                  {NAMED_TRICKS.map((t) => (
                    <Button
                      key={t.slug}
                      size="compact-xs"
                      variant="light"
                      onClick={() => void applyNamedTrick(t)}
                    >
                      {t.label}
                    </Button>
                  ))}
                  <Menu position="bottom-end">
                    <Menu.Target>
                      <Button
                        size="compact-xs"
                        variant="light"
                        rightSection={<DropdownIcon size={12} />}
                      >
                        {t('animator.harness.moreExamples')}
                      </Button>
                    </Menu.Target>
                    <Menu.Dropdown mah="50dvh" style={{ overflowY: 'auto' }}>
                      {choices.examples.map(({ value, label }) => (
                        <Menu.Item
                          key={value}
                          onClick={() => choosePreset(value)}
                          rightSection={
                            <Text size="xs" c="dimmed">
                              {PRESETS[value].auto?.pattern}
                            </Text>
                          }
                        >
                          {label}
                        </Menu.Item>
                      ))}
                    </Menu.Dropdown>
                  </Menu>
                </Group>
              </>
            ) : null}

            {cardShown ? (
              <>
                <Divider orientation="vertical" visibleFrom="sm" />

                <Stack gap={4} w={{ base: '100%', sm: 'auto' }}>
                  <Group gap={4} wrap="nowrap">
                    <Text size="xs" fw={600} tt="uppercase" c="dimmed">
                      {t('animator.harness.choreography')}
                    </Text>
                    <Popover width={280} position="bottom-start">
                      <Popover.Target>
                        <ActionIcon size="xs" aria-label="How the editor works">
                          <HelpIcon size={12} />
                        </ActionIcon>
                      </Popover.Target>
                      <Popover.Dropdown>
                        <Stack gap={8}>
                          <Text size="xs" lh={1.4}>
                            {t('animator.harness.dragControlPoint')}
                          </Text>
                          <Text size="xs" lh={1.4}>
                            Click or drag a point to select it, then add points to shape its way or
                            remove them. A point a move sets (Moves) has no handle: change the move.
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
                                <Text size="xs">{label}</Text>
                              </Group>
                            ))}
                          </Group>
                        </Stack>
                      </Popover.Dropdown>
                    </Popover>
                  </Group>
                  <Group gap="xs">
                    <Select
                      aria-label={t('animator.harness.choreography')}
                      size="xs"
                      w={{ base: 'auto', sm: 240 }}
                      flex={{ base: '1 1 160px', sm: 'none' }}
                      // the movement's source reads as the value, not as an empty field's hint
                      styles={
                        ownMovement
                          ? {
                              input: {
                                '--input-placeholder-color': 'var(--mantine-color-text)',
                              } as CSSProperties,
                            }
                          : undefined
                      }
                      placeholder={
                        ownMovement
                          ? `Own movement, ${MOVEMENT_FROM[movementFrom ?? 'edited']}`
                          : PRESETS[preset].label
                      }
                      value={
                        savedSel
                          ? `${SAVED_PREFIX}${savedSel}`
                          : !ownMovement && choices.styles.some((s) => s.value === preset)
                            ? preset
                            : null
                      }
                      onChange={(v) => {
                        if (!v) return
                        if (v.startsWith(SAVED_PREFIX))
                          loadSavedPreset(v.slice(SAVED_PREFIX.length))
                        else choosePreset(v)
                      }}
                      allowDeselect={false}
                      data={[
                        { group: t('animator.harness.styles'), items: choices.styles },
                        ...(Object.keys(savedPresets).length > 0
                          ? [
                              {
                                group: t('common.saved'),
                                items: Object.keys(savedPresets).map((n) => ({
                                  value: `${SAVED_PREFIX}${n}`,
                                  label: n,
                                })),
                              },
                            ]
                          : []),
                      ]}
                    />
                    <Tooltip
                      label={
                        editDoc
                          ? t('animator.harness.closeChoreographyEditor')
                          : t('common.editNoun', {
                              noun: lowercaseFirst(t('animator.harness.choreography')),
                            })
                      }
                    >
                      <ActionIcon
                        size="lg"
                        variant={editDoc ? 'filled' : 'light'}
                        aria-label={t('common.editNoun', {
                          noun: lowercaseFirst(t('animator.harness.choreography')),
                        })}
                        aria-pressed={editDoc !== null}
                        onClick={toggleEditor}
                      >
                        <EditIcon size={16} />
                      </ActionIcon>
                    </Tooltip>
                    <CopyAnimation onCopy={copyAnimation} />
                    {choreo && !editDoc ? (
                      <Tooltip label={`Back to the ${PRESETS[preset].label} preset's movement`}>
                        <Button
                          size="xs"
                          variant="default"
                          onClick={() => {
                            setChoreo(null)
                            setMovementFrom(null)
                          }}
                        >
                          Use the preset
                        </Button>
                      </Tooltip>
                    ) : null}
                  </Group>
                  {/* The transforms, then how the hands throw and catch, then the props. The
                  editor's document has the transforms drawn in, so they are for when it is
                  closed. Inverted, claw and penguin are hand styles, in that menu; one a
                  trick still has as a modifier shows here, to be taken off. */}
                  <Group gap={4}>
                    {Object.entries(MODIFIERS)
                      .filter(([key]) => TRANSFORMS.includes(key) || modifiers.includes(key))
                      .map(([key, m]) => {
                        const Icon = MODIFIER_ICONS[key]
                        const on = modifiers.includes(key)
                        return (
                          <Tooltip
                            key={key}
                            label={
                              editDoc
                                ? `${m.label}: close the movement editor to turn it on or off. Its movement has the modifiers drawn in; open it again and this one is drawn in too.`
                                : `${m.label}: ${m.note}`
                            }
                            multiline
                            w={240}
                          >
                            {/* a wrapper, so the tooltip shows while the button is disabled */}
                            <span>
                              <ActionIcon
                                size="lg"
                                variant={on ? 'filled' : 'default'}
                                aria-label={m.label}
                                aria-pressed={on}
                                disabled={editDoc !== null}
                                onClick={() =>
                                  setModifiers(
                                    cleanModifiers(
                                      on ? modifiers.filter((k) => k !== key) : [...modifiers, key],
                                    ),
                                  )
                                }
                              >
                                <Icon size={18} />
                              </ActionIcon>
                            </span>
                          </Tooltip>
                        )
                      })}
                    <Divider orientation="vertical" mx={2} />
                    <Tooltip label="Moves on chosen throws: a slam, a circle, an arm under...">
                      <Button
                        size="xs"
                        px="xs"
                        leftSection={<ThrowMovesIcon size={18} />}
                        variant={rules.length > 0 ? 'light' : 'default'}
                        aria-label="Moves on chosen throws"
                        aria-pressed={rulesOpen}
                        onClick={() => setRulesOpen((o) => !o)}
                      >
                        {t('animator.harness.moves')}
                        {rules.length > 0 ? ` (${rules.length})` : ''}
                      </Button>
                    </Tooltip>
                    <BeatStylesMenu
                      throws={beatThrows}
                      style={style}
                      onStyleChange={setStyle}
                      throwStyles={throwStyles}
                      onThrowStylesChange={setThrowStyles}
                    />
                    {mobile ? layersMenu : null}
                  </Group>
                </Stack>
              </>
            ) : null}

            {mobile && !(slidersOpen && cardOpen) ? null : (
              <>
                <Divider orientation="vertical" visibleFrom="sm" />

                <Stack gap={2} miw={130}>
                  <Tooltip label={TEMPO_HINT} multiline w={260}>
                    <Group gap={4} wrap="nowrap">
                      <MetronomeIcon size={13} />
                      <Text size="xs" c="dimmed">
                        {t('animator.tempoBeatsS', { tempo: tempo.toFixed(1) })}
                      </Text>
                      <HintIcon size={12} />
                    </Group>
                  </Tooltip>
                  <TempoSlider value={tempo} onChange={setTempo} />
                </Stack>

                <Stack gap={2} miw={190}>
                  <Tooltip label={SPEED_HINT} multiline w={260}>
                    <Group gap={4} wrap="nowrap">
                      <SpeedIcon size={13} />
                      <Text size="xs" c="dimmed">
                        {t('animator.harness.speedX', { speed: speed.toFixed(2) })}
                      </Text>
                      <HintIcon size={12} />
                    </Group>
                  </Tooltip>
                  <SpeedSlider value={speed} onChange={setSpeed} />
                </Stack>

                <Stack gap={2} miw={190}>
                  <Group gap={4} wrap="nowrap">
                    <DwellIcon size={13} />
                    <Tooltip label={DWELL_CAPPED_NOTE} multiline w={260} disabled={!dwellCapped}>
                      <Text size="xs" c="dimmed">
                        {t('animator.dwellDwellPct', { dwellPct: dwellPct.toFixed(0) })}
                        {dwellCapped ? ' · capped' : ''}
                      </Text>
                    </Tooltip>
                  </Group>
                  <DwellSlider value={dwellPct} onChange={changeDwell} />
                </Stack>
              </>
            )}
            {mobile ? null : layersMenu}
          </Group>
        </Paper>

        {error ? (
          <Alert
            color={dangerColor}
            title={t('animator.harness.invalidPattern')}
            style={{ maxWidth: 320, alignSelf: 'flex-start' }}
          >
            {error}
          </Alert>
        ) : null}
      </Stack>

      <Flex style={{ flex: 1, minHeight: 0 }} direction={{ base: 'column', sm: 'row' }}>
        <div
          ref={stageRef}
          style={{
            position: 'relative',
            flex: 1,
            minHeight: 0,
            minWidth: 0,
            background: bodyColor,
          }}
        >
          <PatternAnimator
            ref={animatorRef}
            figureUrl={AVATAR_URL}
            pattern={applied}
            preset={preset}
            choreo={choreo ?? undefined}
            rules={rules}
            modifiers={modifiers}
            dwellPct={dwellPct}
            tempo={tempo}
            speed={speed}
            styles={styles}
            playing={playing && !clipDrives}
            layers={layers}
            prop={prop}
            palette={animatorPalette}
            overlay={false}
            background={bodyColor}
            dark={colorScheme === 'dark'}
            debug={debug}
            onError={setError}
            onWarnings={handleWarnings}
            onSim={(built, input) => {
              setSim(built)
              setSimInput(input ?? undefined)
            }}
            onProps={handleProps}
            selectedProp={selectedProp ?? shownTimelineProp?.id ?? null}
            selectedSpan={selectedProp === null ? (shownTimelineProp?.span ?? null) : null}
            onPickProp={setSelectedProp}
            choreoEdit={choreoEdit}
            onThrows={metronome ? handTick : undefined}
          />

          {propInfos.length > 0 ? (
            // The selected prop's card hangs from the chips as a popover, so it
            // finds room in the window, not only in the stage. Not portalled,
            // so it shows in full screen too; it closes with the selection, not
            // on a click outside, which may be a click picking another prop.
            // It steps aside while a drawer or dialog is open over the stage,
            // and comes back with the selection when that closes.
            <Popover
              opened={
                (selectedInfo !== undefined || allPropsOpen) && !jmlOpen && pickingFor === null
              }
              position="bottom-end"
              width={300}
              withinPortal={false}
              trapFocus={false}
              closeOnEscape={false}
            >
              <Popover.Target>
                <Group
                  gap={2}
                  role="group"
                  aria-label={noun('prop', 2, 'title')}
                  style={{ position: 'absolute', top: 12, right: 12, zIndex: 10 }}
                >
                  <Tooltip label={t('animator.harness.allProps')}>
                    <ActionIcon
                      size="lg"
                      variant={allPropsOpen && selectedProp === null ? 'default' : 'subtle'}
                      color={neutralColor}
                      aria-label={t('animator.harness.allProps')}
                      aria-pressed={allPropsOpen && selectedProp === null}
                      onClick={() => {
                        const on = allPropsOpen && selectedProp === null
                        setSelectedProp(null)
                        setAllPropsOpen(!on)
                      }}
                    >
                      <PropIcon size={20} />
                    </ActionIcon>
                  </Tooltip>
                  <Divider orientation="vertical" mx={2} />
                  {propInfos.map((info) => {
                    const Icon = PROP_ICONS[propTypeOf(info)]
                    const on = info.id === selectedProp
                    const label = t('animator.harness.propNumber', { i: info.id + 1 })
                    return (
                      <Tooltip key={info.id} label={label}>
                        <ActionIcon
                          size="lg"
                          variant={on ? 'default' : 'subtle'}
                          aria-label={t('animator.harness.selectProp', { i: info.id + 1 })}
                          aria-pressed={on}
                          onClick={() => {
                            setAllPropsOpen(false)
                            setSelectedProp(on ? null : info.id)
                          }}
                        >
                          <Icon size={20} color={propColorOf(info)} />
                        </ActionIcon>
                      </Tooltip>
                    )
                  })}
                </Group>
              </Popover.Target>
              <Popover.Dropdown p="xs" mah="calc(100dvh - 140px)" style={{ overflowY: 'auto' }}>
                <Stack gap={8}>
                  <Group justify="space-between" wrap="nowrap" gap={4}>
                    <Text size="sm" fw={600} flex={1}>
                      {selectedInfo
                        ? t('animator.harness.propNumber', { i: selectedInfo.id + 1 })
                        : t('animator.harness.allProps')}
                    </Text>
                    <Button
                      size="compact-xs"
                      variant="subtle"
                      color={neutralColor}
                      leftSection={<ResetIcon size={14} />}
                      disabled={!propsChanged}
                      onClick={resetProps}
                    >
                      {t('animator.harness.resetProps')}
                    </Button>
                    <CloseButton
                      size="sm"
                      aria-label={t('animator.harness.deselectProp')}
                      onClick={() => {
                        setSelectedProp(null)
                        setAllPropsOpen(false)
                      }}
                    />
                  </Group>
                  {selectedInfo ? null : allPropsEditor}
                </Stack>
                {selectedInfo ? (
                  <Stack gap={8} mt={8}>
                    {propEditor(selectedInfo)}
                    <Text size="xs" fw={600} tt="uppercase" c="dimmed">
                      {t('animator.harness.propMoves')}
                    </Text>
                    {selectedPropMoves.map(({ i, id }) => {
                      const tile = LIBRARY_TILES.find((e) => e.id === id)
                      return (
                        <Group key={i} gap={6} wrap="nowrap">
                          {tile ? <tile.Icon size={16} /> : null}
                          <Text size="xs" flex={1}>
                            {tile?.label ?? id}
                          </Text>
                          <Tooltip label={t('animator.harness.editPropMove')}>
                            <ActionIcon
                              size="sm"
                              aria-label={t('animator.harness.editPropMove')}
                              onClick={() => setRulesOpen(true)}
                            >
                              <EditIcon size={14} />
                            </ActionIcon>
                          </Tooltip>
                          <ActionIcon
                            size="sm"
                            color={dangerColor}
                            aria-label={t('animator.rules.remove')}
                            onClick={() => setRules(rules.filter((_, j) => j !== i))}
                          >
                            <DeleteIcon size={14} />
                          </ActionIcon>
                        </Group>
                      )
                    })}
                    <Button
                      size="xs"
                      variant="default"
                      leftSection={<ThrowMovesIcon size={14} />}
                      onClick={() => setPickingFor(selectedInfo.id)}
                      style={{ alignSelf: 'flex-start' }}
                    >
                      {t('animator.rules.addMove')}
                    </Button>
                  </Stack>
                ) : null}
              </Popover.Dropdown>
            </Popover>
          ) : null}

          {editDoc ? (
            <Paper
              shadow="md"
              radius="md"
              p="xs"
              style={{ position: 'absolute', top: 12, left: 12, zIndex: 10, width: 250 }}
            >
              <Stack gap={8}>
                <Group justify="space-between" wrap="nowrap">
                  <Text size="xs" fw={600} tt="uppercase" c="dimmed">
                    {t('animator.harness.choreographyEditor')}
                  </Text>
                  <Tooltip label={editorCollapsed ? 'Show the editor' : 'Fold the editor away'}>
                    <ActionIcon
                      size="sm"
                      aria-label={editorCollapsed ? 'Show the editor' : 'Fold the editor away'}
                      aria-expanded={!editorCollapsed}
                      onClick={() => setEditorCollapsed((c) => !c)}
                    >
                      {editorCollapsed ? <DropdownIcon size={14} /> : <CollapseIcon size={14} />}
                    </ActionIcon>
                  </Tooltip>
                </Group>
                <Text size="xs" hiddenFrom="sm">
                  {t('animator.harness.editingOnMobile')}
                </Text>
                {editorCollapsed ? null : (
                  <>
                    {eventFocus ? (
                      <Group gap={4} wrap="nowrap">
                        <Text size="xs" flex={1}>
                          Points of the {eventFocus.hand === 0 ? 'right' : 'left'} hand&apos;s hold
                          picked on the timeline
                        </Text>
                        <CloseButton
                          size="sm"
                          aria-label="Show every event's points"
                          onClick={() => {
                            setEventFocus(null)
                            setTimelineProp(null)
                          }}
                        />
                      </Group>
                    ) : null}
                    {selectedHandle?.target.kind === 'rule' ? (
                      <Text size="xs" c="dimmed">
                        Set by move {selectedHandle.target.rule + 1}: dragging it changes the move,
                        for every throw it is on.
                      </Text>
                    ) : null}
                    <ChoreoEditorPanel
                      doc={editDoc}
                      selected={editSel}
                      onChange={(next, sel) => {
                        setEditDoc(next)
                        setEditSel(sel)
                      }}
                      mirror={symmetry.on}
                      onMirrorChange={setMirror}
                      fullPeriod={fullPeriod}
                      throws={patternThrows}
                    />
                    <Tooltip label="Points snap to a grid of this cell in the plane they are dragged in">
                      <Group gap={6} wrap="nowrap">
                        <Text size="xs" style={{ whiteSpace: 'nowrap' }}>
                          Grid, cm
                        </Text>
                        <SegmentedControl
                          size="xs"
                          aria-label="Grid, cm"
                          value={String(grid)}
                          onChange={(v) => setGrid(Number(v))}
                          data={[
                            { value: '0', label: 'Off' },
                            ...[2, 5, 10, 20].map((n) => ({ value: String(n), label: String(n) })),
                          ]}
                        />
                      </Group>
                    </Tooltip>
                    <Divider />
                    <Group gap="xs" wrap="nowrap">
                      <TextInput
                        size="xs"
                        placeholder={t('animator.harness.presetName')}
                        value={presetName}
                        onChange={(e) => setPresetName(e.currentTarget.value)}
                        onKeyDown={(e) => e.key === 'Enter' && saveCurrentPreset()}
                        flex={1}
                        aria-label={t('animator.harness.presetName')}
                      />
                      <Tooltip label={t('animator.harness.saveChoreographyBrowser')}>
                        <ActionIcon
                          size="lg"
                          variant="light"
                          aria-label={t('animator.harness.savePreset')}
                          disabled={!presetName.trim()}
                          onClick={saveCurrentPreset}
                        >
                          <SaveIcon size={16} />
                        </ActionIcon>
                      </Tooltip>
                      {savedSel ? (
                        <Tooltip
                          label={t('animator.harness.deleteSavedSavedSel', {
                            savedSel,
                          })}
                        >
                          <ActionIcon
                            size="lg"
                            color={dangerColor}
                            aria-label={t('animator.harness.deleteSavedPreset')}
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
                            {copied ? t('common.copied') : t('animator.harness.copyJSON')}
                          </Button>
                        )}
                      </CopyButton>
                      <CopyButton value={jlHandsExport}>
                        {({ copied, copy }) => (
                          <Tooltip label={t('animator.harness.jugglingLabHands')}>
                            <Button
                              size="xs"
                              variant="light"
                              leftSection={<ExportIcon size={12} />}
                              onClick={copy}
                            >
                              {copied ? t('common.copied') : t('animator.harness.jLHands')}
                            </Button>
                          </Tooltip>
                        )}
                      </CopyButton>
                      <Tooltip label="Load a Juggling Lab pattern written in JML">
                        <Button
                          size="xs"
                          variant="light"
                          leftSection={<UploadIcon size={12} />}
                          onClick={() => setJmlOpen(true)}
                        >
                          Import JML
                        </Button>
                      </Tooltip>
                      <Button
                        size="xs"
                        variant="subtle"
                        onClick={() => {
                          setEditSel(null)
                          setJmlNote(null)
                          setEditDoc(baseEditDoc())
                        }}
                      >
                        {t('common.reset')}
                      </Button>
                    </Group>
                    {jmlNote ? (
                      <Text size="xs" c={warningColor}>
                        {jmlNote}
                      </Text>
                    ) : null}
                  </>
                )}
              </Stack>
            </Paper>
          ) : null}

          <Drawer
            opened={pickingFor !== null}
            onClose={() => setPickingFor(null)}
            position="right"
            size="lg"
            title={t('animator.rules.addMove')}
          >
            {pickingFor !== null ? (
              <Stack gap="xs">
                <MoveGrid
                  value=""
                  preview={previewPropMove}
                  tempo={tempo}
                  onChange={(id) => {
                    setRules([...rules, propMove(pickingFor, id)])
                    setPickingFor(null)
                  }}
                />
                <Button variant="subtle" size="xs" onClick={() => setPickingFor(null)}>
                  {t('common.cancel')}
                </Button>
              </Stack>
            ) : null}
          </Drawer>

          <Modal
            opened={jmlOpen}
            onClose={() => setJmlOpen(false)}
            title="Import a Juggling Lab pattern"
          >
            <Stack gap="sm">
              <Text size="sm" c="dimmed">
                Paste a pattern in Juggling Lab&apos;s JML, as a .jml file holds it. Its hands move
                as it says, on the beats of its own siteswap, or of {applied} if it names none.
              </Text>
              <Textarea
                label="JML"
                placeholder="<pattern> ... </pattern>"
                autosize
                minRows={6}
                maxRows={14}
                styles={{ input: { fontFamily: 'var(--mantine-font-family-monospace)' } }}
                value={jmlText}
                error={jmlError}
                onChange={(e) => {
                  setJmlText(e.currentTarget.value)
                  setJmlError(null)
                }}
              />
              <Group justify="flex-end">
                <Button
                  leftSection={<UploadIcon size={14} />}
                  disabled={!jmlText.trim()}
                  onClick={importJmlText}
                >
                  Import
                </Button>
              </Group>
            </Stack>
          </Modal>

          {mobile && !toolbarOpen && !recording ? (
            <Tooltip label={t('animator.harness.showToolbar')}>
              <ActionIcon
                size="lg"
                variant="default"
                aria-label={t('animator.harness.showToolbar')}
                onClick={() => setToolbarOpen(true)}
                style={{ position: 'absolute', bottom: 16, right: 12, zIndex: 10 }}
              >
                <ShowToolbarIcon size={18} />
              </ActionIcon>
            </Tooltip>
          ) : (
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
              {/* one line: the view and sound on the left, the transport in the middle, keeping on the right */}
              <Group gap={mobile ? 0 : 4} wrap="nowrap">
                <ShortcutHint shortcut="M" label={metronome ? 'Metronome off' : 'Metronome on'}>
                  <ActionIcon
                    size="lg"
                    variant={metronome ? 'filled' : 'subtle'}
                    aria-label={t('common.metronome')}
                    aria-pressed={metronome}
                    onClick={toggleMetronome}
                  >
                    <MetronomeIcon size={18} />
                  </ActionIcon>
                </ShortcutHint>
                <ShortcutHint
                  shortcut="O"
                  label={
                    layers.traces
                      ? t('animator.harness.hideOrbits')
                      : t('animator.harness.showOrbits')
                  }
                >
                  <ActionIcon
                    size="lg"
                    variant={layers.traces ? 'filled' : 'subtle'}
                    aria-label={
                      layers.traces
                        ? t('animator.harness.hideOrbits')
                        : t('animator.harness.showOrbits')
                    }
                    aria-pressed={layers.traces}
                    onClick={toggleOrbits}
                  >
                    <TrailsIcon size={18} />
                  </ActionIcon>
                </ShortcutHint>
                {(() => {
                  const cur = CAM_VIEWS.find((v) => v.value === camView) ?? CAM_VIEWS[0]
                  const next = CAM_VIEWS[(CAM_VIEWS.indexOf(cur) + 1) % CAM_VIEWS.length]
                  const CamIcon = cur.Icon
                  return (
                    <ShortcutHint
                      shortcut="V"
                      label={`Camera: ${cur.label}. Click for ${next.label.toLowerCase()}`}
                    >
                      <ActionIcon
                        size="lg"
                        aria-label={`Camera: ${cur.label}. Click for the next view.`}
                        onClick={cycleCamView}
                      >
                        {/* what the camera sees, a camera in the corner */}
                        <CamIcon size={20} />
                      </ActionIcon>
                    </ShortcutHint>
                  )
                })()}
                {mobile ? null : (
                  <>
                    <Tooltip label={timelineOn ? 'Hide the timeline' : 'The events on a timeline'}>
                      <ActionIcon
                        size="lg"
                        variant={timelineOn ? 'filled' : 'subtle'}
                        aria-label="Timeline"
                        aria-pressed={timelineOn}
                        onClick={() => setTimelineOn((on) => !on)}
                      >
                        <TimelineIcon size={18} />
                      </ActionIcon>
                    </Tooltip>
                    <Tooltip label={compareOn ? 'Hide the clip' : 'Compare with a clip'}>
                      <ActionIcon
                        size="lg"
                        variant={compareOn ? 'filled' : 'subtle'}
                        aria-label="Compare with a clip"
                        aria-pressed={compareOn}
                        onClick={() => setCompareOn((on) => !on)}
                      >
                        <CompareClipIcon size={18} />
                      </ActionIcon>
                    </Tooltip>
                  </>
                )}
                {!error && problems.length > 0 ? (
                  // the choreography's warnings over the stage, on demand, so they never move it
                  <Popover position="top" width={360} withinPortal={false}>
                    <Tooltip
                      label={t('animator.harness.choreographyWarningsWarningSummary', {
                        warningSummary,
                      })}
                    >
                      <Popover.Target>
                        <ActionIcon
                          size="lg"
                          color={warningColor}
                          aria-label={t('animator.harness.choreographyWarningsWarningSummary', {
                            warningSummary,
                          })}
                        >
                          <WarningIcon size={18} />
                        </ActionIcon>
                      </Popover.Target>
                    </Tooltip>
                    <Popover.Dropdown>
                      <Stack gap={6}>
                        <Text size="sm" fw={600}>
                          {t('animator.harness.choreographyWarningsWarningSummary', {
                            warningSummary,
                          })}
                        </Text>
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
                            {t('animator.harness.markerScenePoints')}
                          </Text>
                        </Stack>
                      </Stack>
                    </Popover.Dropdown>
                  </Popover>
                ) : null}
                <Divider orientation="vertical" />
                <Group gap={0} wrap="nowrap">
                  <ShortcutHint shortcut="," label="Back one frame">
                    <ActionIcon
                      size="sm"
                      visibleFrom="sm"
                      aria-label={t('animator.harness.stepBackFrame')}
                      onClick={() => stepAnyFrame(-1)}
                    >
                      <FrameBackIcon size={14} />
                    </ActionIcon>
                  </ShortcutHint>
                  <ShortcutHint shortcut="J" label="Back one beat">
                    <ActionIcon
                      size="lg"
                      aria-label={t('animator.harness.stepBackBeat')}
                      onClick={() => stepBeat(-1)}
                    >
                      <BeatBackIcon size={18} />
                    </ActionIcon>
                  </ShortcutHint>
                </Group>
                <ShortcutHint
                  shortcut={['Space', 'K']}
                  label={isPlaying ? t('common.pause') : t('common.play')}
                >
                  <ActionIcon
                    size="lg"
                    variant="filled"
                    aria-label={isPlaying ? t('common.pause') : t('common.play')}
                    onClick={togglePlay}
                  >
                    {isPlaying ? <PauseIcon size={18} /> : <PlayIcon size={18} />}
                  </ActionIcon>
                </ShortcutHint>
                <Group gap={0} wrap="nowrap">
                  <ShortcutHint shortcut="L" label="Forward one beat">
                    <ActionIcon
                      size="lg"
                      aria-label={t('animator.harness.stepForwardBeat')}
                      onClick={() => stepBeat(1)}
                    >
                      <BeatForwardIcon size={18} />
                    </ActionIcon>
                  </ShortcutHint>
                  <ShortcutHint shortcut="." label="Forward one frame">
                    <ActionIcon
                      size="sm"
                      visibleFrom="sm"
                      aria-label={t('animator.harness.stepForwardFrame')}
                      onClick={() => stepAnyFrame(1)}
                    >
                      <FrameForwardIcon size={14} />
                    </ActionIcon>
                  </ShortcutHint>
                </Group>
                <Divider orientation="vertical" />
                {/* recording starts from the menu; while it runs, its stop stays in sight */}
                {recording ? (
                  <ShortcutHint shortcut="R" label="Stop recording, download the video">
                    <ActionIcon
                      size="lg"
                      variant="filled"
                      color={recordingColor}
                      aria-label={t('common.stopRecording')}
                      onClick={stopRecording}
                    >
                      <StopIcon size={18} />
                    </ActionIcon>
                  </ShortcutHint>
                ) : null}
                <ShortcutHint
                  shortcut="F"
                  label={isFullscreen ? t('common.exitFullScreen') : t('common.fullScreen')}
                >
                  <ActionIcon
                    size="lg"
                    aria-label={isFullscreen ? t('common.exitFullScreen') : t('common.fullScreen')}
                    onClick={toggleFullscreen}
                  >
                    {isFullscreen ? <ExitFullscreenIcon size={18} /> : <FullscreenIcon size={18} />}
                  </ActionIcon>
                </ShortcutHint>
                {/* in the stage, not a portal, so it shows in full screen too */}
                <Menu position="top-end" withinPortal={false}>
                  {/* below, clear of the menu that opens above */}
                  <Tooltip label={t('common.moreActions')} position="bottom">
                    <Menu.Target>
                      <ActionIcon size="lg" aria-label={t('common.moreActions')}>
                        <MoreIcon size={18} />
                      </ActionIcon>
                    </Menu.Target>
                  </Tooltip>
                  <Menu.Dropdown>
                    <Menu.Item
                      leftSection={<RecordIcon size={16} />}
                      rightSection={
                        <Text size="xs" c="dimmed">
                          R
                        </Text>
                      }
                      disabled={recording}
                      onClick={startRecording}
                    >
                      {t('animator.harness.recordVideo')}
                    </Menu.Item>
                  </Menu.Dropdown>
                </Menu>
                {recording ? null : (
                  <Tooltip label={t('animator.harness.hideToolbar')}>
                    <ActionIcon
                      size="lg"
                      hiddenFrom="sm"
                      aria-label={t('animator.harness.hideToolbar')}
                      onClick={() => setToolbarOpen(false)}
                    >
                      <HideToolbarIcon size={18} />
                    </ActionIcon>
                  </Tooltip>
                )}
              </Group>
            </Paper>
          )}
        </div>
        {compareOn ? (
          <Paper
            p="xs"
            radius={0}
            w={{ base: '100%', sm: '40%' }}
            h={{ base: '45%', sm: '100%' }}
            style={{ overflowY: 'auto', flexShrink: 0 }}
          >
            <ClipComparePanel
              ref={clipRef}
              animator={animatorRef}
              pathBeats={pathBeats}
              tempo={tempo}
              builds={builds}
              speed={speed}
              onPlayingChange={setClipPlaying}
              clip={clip}
              onClip={setClip}
              lojGif={review?.trick?.gif}
              onRead={readClipMovement}
            />
          </Paper>
        ) : null}
      </Flex>
      {/* Under the stage, so it stays in view: the events on a timeline, and the
          moves on chosen throws beside them, whose events the timeline lights. */}
      {showTimeline || rulesOpen ? (
        <Paper p="xs" radius={0} style={{ flexShrink: 0 }}>
          <Flex gap="md" direction={{ base: 'column', lg: 'row' }} align="stretch">
            {showTimeline ? (
              <div style={{ flex: 1, minWidth: 0, maxHeight: '32dvh', overflowY: 'auto' }}>
                <EventTimelinePanel
                  folded={!timelineUnfolded}
                  onFoldedChange={(f) => setTimelineUnfolded(!f)}
                  sim={sim}
                  input={simInput}
                  motion={motion}
                  dwellPct={dwellPct}
                  tempo={tempo}
                  beatNow={beatNow}
                  onSeek={(beat) =>
                    clipDrives
                      ? clipRef.current?.seekBeat(beat)
                      : animatorRef.current?.seekBeats(beat)
                  }
                  onPick={(e) => {
                    // deselected: every event's points and every prop again
                    if (e === null) {
                      setEventFocus(null)
                      setTimelineProp(null)
                      return
                    }
                    if (clipDrives) clipRef.current?.pause()
                    else setPlaying(false)
                    if (!sim) return
                    // the prop the hold holds, drawn out on the stage as a prop picked there is
                    const end = sim.loop.start + e.end
                    const held = sim.handSegs[e.lane]?.find(
                      (seg) =>
                        seg.kind === 'carry' && seg.props?.length && Math.abs(seg.t1 - end) < 1e-6,
                    )
                    const id = held?.kind === 'carry' ? held.props?.[0] : undefined
                    // that hold, from its catch, and the flight it throws to where it lands
                    const thrown =
                      held && id !== undefined
                        ? sim.ballSegs[id]?.find(
                            (seg) => seg.kind === 'flight' && Math.abs(seg.t0 - held.t1) < 1e-6,
                          )
                        : undefined
                    setTimelineProp(
                      held && id !== undefined
                        ? { id, pattern: applied, span: [held.t0, thrown?.t1 ?? held.t1] }
                        : null,
                    )
                    if (e.at !== null)
                      setEventFocus({ hand: e.lane, beat: sim.loop.start + e.at, pattern: applied })
                  }}
                  onAddRule={(rule) => setRules((r) => [...r, rule])}
                  onToggleArmSwitch={(select) =>
                    // a switch of the arm on top at that beat: added, or the one there removed
                    setRules((r) => {
                      const key = JSON.stringify(select)
                      const i = r.findIndex(
                        (x) =>
                          JSON.stringify(x.select) === key &&
                          x.mods?.length === 1 &&
                          x.mods[0].id === 'armswap',
                      )
                      return i < 0
                        ? [...r, { select, mods: [{ id: 'armswap' }] }]
                        : r.filter((_, j) => j !== i)
                    })
                  }
                  onEditRule={(i) => {
                    setRulesOpen(true)
                    setFocusedRule(i)
                  }}
                  onSetDwell={(select, beats) =>
                    // the event's dwell rule, replaced where it has one
                    setRules((r) => {
                      const key = JSON.stringify(select)
                      const rule: Rule = { select, ops: [{ op: 'dwell', beats }] }
                      const i = r.findIndex(
                        (x) =>
                          JSON.stringify(x.select) === key &&
                          x.ops?.length === 1 &&
                          x.ops[0].op === 'dwell' &&
                          !x.mods?.length &&
                          x.at === undefined,
                      )
                      return i < 0 ? [...r, rule] : r.map((x, j) => (j === i ? rule : x))
                    })
                  }
                  hoveredRule={hoveredRule}
                  onTouches={setTouches}
                  {...(review && {
                    remarks: review.remarks,
                    onRemarksChange: review.onRemarksChange,
                  })}
                />
              </div>
            ) : null}
            {rulesOpen ? (
              <Stack
                gap={4}
                w={{ base: '100%', lg: showTimeline ? '40%' : '100%' }}
                style={{ flexShrink: 0, maxHeight: '32dvh', overflowY: 'auto' }}
              >
                <Group justify="space-between" wrap="nowrap">
                  <Text size="xs" fw={600} tt="uppercase" c="dimmed">
                    Moves on chosen throws
                  </Text>
                  <CloseButton
                    size="sm"
                    aria-label="Close the moves"
                    onClick={() => {
                      setRulesOpen(false)
                      setFocusedRule(null)
                    }}
                  />
                </Group>
                <ChoreoRulesPanel
                  rules={rules}
                  onChange={setRules}
                  preview={previewRules}
                  tempo={tempo}
                  onHover={setHoveredRule}
                  touches={touches}
                  focused={focusedRule}
                />
              </Stack>
            ) : null}
          </Flex>
        </Paper>
      ) : null}
    </Flex>
  )
}
