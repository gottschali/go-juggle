import {
  ActionIcon,
  Anchor,
  Box,
  Button,
  Chip,
  Code,
  Grid,
  Group,
  NavLink,
  NumberInput,
  ScrollArea,
  SegmentedControl,
  Select,
  Slider,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
  Tooltip,
  useComputedColorScheme,
} from '@mantine/core'
import { useLocalStorage } from '@mantine/hooks'
import {
  buildSim,
  dwellPctToBeats,
  type EventChoreo,
  type Rule,
  type Sim,
  type SimInput,
  type SimThrow,
  type Violation,
} from '@gojuggle/animator-core'
import { docOf, MODIFIERS, specFor, type MotionSettings } from '@gojuggle/animator-presets'
import {
  PatternAnimator,
  type ChoreoEditState,
  type ChoreoPointRef,
  type PatternAnimatorRef,
} from '@gojuggle/animator-react'
import type { Layers, PropStyle } from '@gojuggle/animator-three'
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useUrlState } from '../lib/urlState'
import animations from '../../../../internal/builtin/data/libraryofjuggling-animation.json' with { type: 'json' }
import loj from '../../../../internal/builtin/data/libraryofjuggling.json' with { type: 'json' }
import type { TrickAnimation } from '../api/types'
import {
  achievedColor,
  animatorPalette,
  animatorPropColors,
  dangerColor,
  warningColor,
} from '../colors'
import { AVATAR_URL } from '../hooks/useFigureStyle'
import { useMantineBodyColor } from '../hooks/useMantineBodyColor'
import {
  DoneIcon,
  EditIcon,
  FrameBackIcon,
  FrameForwardIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PreviousIcon,
  SearchIcon,
  WarningIcon,
} from '../icons'
import {
  ANIMATOR_RANGES,
  cleanModifiers,
  fromTrickAnimation,
  movementOf,
  presetsFor,
  throwStylesOf,
  toTrickAnimation,
  withPreset,
  type AnimatorSettings,
} from '../lib/animatorSettings'
import { symmetryOf, withMirror } from '../lib/choreoEditing'
import {
  addressOf,
  eventsTouchedBy,
  inspectEvent,
  isAt,
  type EventAddress,
} from '../lib/eventInspect'
import { timelineFromSim } from '../lib/eventTimeline'
import { readJugglingGif, type GifFrame } from '../lib/gifChoreo'
import { ChoreoEditorPanel } from './ChoreoEditorPanel'
import { ChoreoRulesPanel } from './ChoreoRulesPanel'
import { EventInspector } from './EventInspector'
import { EventTimeline } from './EventTimeline'
import { HandPathPlot } from './HandPathPlot'

// The review page for the Library of Juggling tricks' animations (#366), in
// the Dev menu: one trick at a time in our animator, beside what the triage
// in internal/builtin/data/libraryofjuggling-animation.json says it needs
// and a link to its page on libraryofjuggling.com to compare against. Its
// preset, dwell and tempo can be changed while it plays, and it can be
// approved, or marked wrong with a comment saying what is wrong. The page
// reads the data from, and saves a trick's entry into, the data file
// through the server's dev routes (internal/web/dev_handlers.go, on with
// `make run`), so a review is a diff to commit. Without them it shows the
// data the app was built with, and saves nothing.

/**
 * A trick's entry: its stored animation, the triage (needs, note) and the
 * review: reviewed is true once approved, false once found wrong, absent
 * until someone has looked, comment says what is wrong, and remarks what
 * is wrong at one event.
 */
type Entry = TrickAnimation & {
  needs: string[]
  note?: string
  reviewed?: boolean
  comment?: string
  remarks?: Remark[]
}

/** A review remark on one event of the animation, picked on the timeline. */
interface Remark {
  at: EventAddress
  text: string
}
type Trick = (typeof loj.tricks)[number]
type Status = 'unreviewed' | 'approved' | 'wrong'

// The server's dev routes (internal/web/dev_handlers.go).
const LOJ_REVIEW_PATH = '/api/v1/dev/loj-review'
const LOJ_GIF_PATH = '/api/v1/dev/loj-gif'

// The data as the app was built with it, brought up to date from the
// server's file when the page opens (it changes with every save).
const ENTRIES = { ...(animations.tricks as Record<string, Entry>) }
const NEEDS = animations.needs as Record<string, string>
const TRICKS: Trick[] = loj.tricks

const statusOf = (e: Entry): Status =>
  e.reviewed === undefined ? 'unreviewed' : e.reviewed ? 'approved' : 'wrong'

/** What the scene draws; the ball paths (traces) can be turned off. */
const layersWith = (traces: boolean): Layers => ({
  props: true,
  hands: true,
  traces,
  body: true,
  floor: true,
})
const STAGE_HEIGHT = 420

/** What the list shows: everything, or the tricks one filter picks. */
const FILTERS: { value: string; label: string; keep: (e: Entry) => boolean }[] = [
  { value: 'all', label: 'All tricks', keep: () => true },
  { value: 'unreviewed', label: 'Not reviewed', keep: (e) => statusOf(e) === 'unreviewed' },
  { value: 'approved', label: 'Approved', keep: (e) => statusOf(e) === 'approved' },
  { value: 'wrong', label: 'Wrong', keep: (e) => statusOf(e) === 'wrong' },
  { value: 'preset', label: 'Has a preset', keep: (e) => !!e.preset },
  { value: 'nothing', label: 'Needs nothing', keep: (e) => e.needs.length === 0 },
  ...Object.keys(NEEDS).map((need) => ({
    value: `need:${need}`,
    label: `Needs ${need}`,
    keep: (e: Entry) => e.needs.includes(need),
  })),
]

const STATUS_OPTIONS: { value: Status; label: string }[] = [
  { value: 'unreviewed', label: 'Not reviewed' },
  { value: 'approved', label: 'Approved' },
  { value: 'wrong', label: 'Wrong' },
]

/** The entry as the data file stores it: only the animation that differs from the defaults. */
function entryOf(
  base: Entry,
  s: AnimatorSettings,
  status: Status,
  comment: string,
  remarks: Remark[],
): Entry {
  return {
    ...toTrickAnimation(s),
    needs: base.needs,
    ...(base.note && { note: base.note }),
    ...(status !== 'unreviewed' && { reviewed: status === 'approved' }),
    ...(comment.trim() && { comment: comment.trim() }),
    ...(remarks.length && { remarks }),
  }
}

// WebCodecs' ImageDecoder, which TypeScript's DOM types leave out. Chrome has
// it; it hands out a GIF's frames one at a time, already composited.
interface FrameDecoder {
  tracks: { ready: Promise<void>; selectedTrack: { frameCount: number } | null }
  completed: Promise<void>
  decode(options: { frameIndex: number }): Promise<{ image: DecodedFrame }>
  close(): void
}
/** A VideoFrame; its duration is in microseconds. */
interface DecodedFrame {
  duration: number | null
  close(): void
}
type FrameDecoderCtor = new (init: { data: ArrayBuffer; type: string }) => FrameDecoder

/** A GIF's frames, and how many milliseconds each one shows. */
interface GifFrames {
  frames: ImageBitmap[]
  delays: number[]
  width: number
  height: number
}

/** A trick's Library of Juggling GIF, frame by frame, through the server's dev routes. */
async function decodeGif(url: string): Promise<GifFrames> {
  const Decoder = (globalThis as unknown as { ImageDecoder?: FrameDecoderCtor }).ImageDecoder
  if (!Decoder)
    throw new Error("this browser can't step through a GIF (no ImageDecoder); Chrome can")
  const res = await fetch(`${LOJ_GIF_PATH}?url=${encodeURIComponent(url)}`)
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { detail?: string }
    throw new Error(body.detail ?? `${res.status} ${res.statusText}`)
  }
  const decoder = new Decoder({ data: await res.arrayBuffer(), type: 'image/gif' })
  try {
    await decoder.tracks.ready
    await decoder.completed
    const count = decoder.tracks.selectedTrack?.frameCount ?? 0
    const frames: ImageBitmap[] = []
    const delays: number[] = []
    for (let i = 0; i < count; i++) {
      const { image } = await decoder.decode({ frameIndex: i })
      // a frame without a delay shows for 100 ms, as browsers play it
      delays.push(image.duration ? image.duration / 1000 : 100)
      frames.push(await createImageBitmap(image as unknown as ImageBitmapSource))
      image.close()
    }
    if (!frames.length) throw new Error('the GIF has no frames')
    return { frames, delays, width: frames[0].width, height: frames[0].height }
  } finally {
    decoder.close()
  }
}

/** A decoded frame's pixels, for reading the GIF (gifChoreo.ts). */
function pixelsOf(frame: ImageBitmap): GifFrame {
  const canvas = new OffscreenCanvas(frame.width, frame.height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('no 2D canvas to read the GIF on')
  ctx.drawImage(frame, 0, 0)
  return ctx.getImageData(0, 0, frame.width, frame.height)
}

/** The GIF's frames once decoded, or why they could not be; null while loading or when off. */
function useGifFrames(url: string, enabled: boolean) {
  const [state, setState] = useState<{ url: string; gif?: GifFrames; error?: string } | null>(null)
  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    decodeGif(url).then(
      (gif) => !cancelled && setState({ url, gif }),
      (err: unknown) => !cancelled && setState({ url, error: (err as Error).message }),
    )
    return () => {
      cancelled = true
    }
  }, [url, enabled])
  return state?.url === url ? state : null
}

const mod = (a: number, n: number) => ((a % n) + n) % n

/**
 * The Library of Juggling GIF beside our animation, the two on one clock:
 * the GIF's frames step or play, and the animator is put at the beat that
 * frame shows. The GIF repeats after `beats` of the pattern (by default the
 * hands' period: its props look alike, so it repeats as soon as the hands
 * do), and `offset` lines our beat 0 up with its first frame.
 */
function useGifCompare(
  gif: string,
  enabled: boolean,
  animator: RefObject<PatternAnimatorRef | null>,
  pathBeats: number | null,
  builds: number,
) {
  const loaded = useGifFrames(gif, enabled)
  const frames = loaded?.gif ?? null
  const [frame, setFrame] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [loopBeats, setLoopBeats] = useState<number | null>(null)
  const [offset, setOffset] = useState(0)
  const beats = loopBeats ?? pathBeats ?? 2

  const { starts, loopMs } = useMemo(() => {
    const at: number[] = []
    let t = 0
    for (const d of frames?.delays ?? []) {
      at.push(t)
      t += d
    }
    return { starts: at, loopMs: t }
  }, [frames])
  const count = starts.length
  const shown = count ? mod(frame, count) : 0
  const beatAt = useCallback(
    (ms: number) => offset + (loopMs ? (ms / loopMs) * beats : 0),
    [offset, loopMs, beats],
  )

  // paused: the animator shows the frame's moment, and again after a rebuild
  useEffect(() => {
    if (!enabled || !count || playing) return
    animator.current?.seekBeats(beatAt(starts[shown]))
  }, [enabled, count, playing, shown, starts, beatAt, builds, animator])

  // playing: the GIF's own clock drives both, from the frame shown
  const startRef = useRef(0)
  useEffect(() => {
    startRef.current = count ? starts[shown] : 0
  })
  useEffect(() => {
    if (!enabled || !count || !playing) return
    let raf = 0
    let last: number | null = null
    let t = startRef.current
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      if (last !== null) t = mod(t + now - last, loopMs)
      last = now
      animator.current?.seekBeats(beatAt(t))
      let f = 0
      while (f + 1 < count && starts[f + 1] <= t) f++
      setFrame(f)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [enabled, count, playing, starts, loopMs, beatAt, animator])

  const step = useCallback(
    (dir: 1 | -1) => {
      setPlaying(false)
      if (count) setFrame((f) => mod(f + dir, count))
    },
    [count],
  )

  return {
    frames,
    error: loaded?.error ?? null,
    frame: shown,
    count,
    setFrame,
    playing,
    setPlaying,
    step,
    beats,
    setLoopBeats,
    offset,
    setOffset,
    beat: count ? mod(beatAt(starts[shown]), Math.max(beats, 1e-9)) : 0,
  }
}

function TrickAnimationView({
  siteswap,
  gif,
  settings,
  editDoc,
  onEdit,
  onAddRule,
  hoveredRule,
  onTouches,
  remarks,
  onRemarksChange,
}: {
  siteswap: string
  /** The trick's Library of Juggling GIF, to compare against. */
  gif: string
  settings: AnimatorSettings
  /** The movement being edited, its points dragged in the scene; null when not editing. */
  editDoc: EventChoreo | null
  onEdit: (next: EventChoreo) => void
  /** Adds a rule to the trick's own, from the event inspector. */
  onAddRule: (rule: Rule) => void
  /** A trick rule hovered in the rules panel (its index), whose events the timeline lights. */
  hoveredRule: number | null
  /** How many events the hovered rule touches. */
  onTouches: (touches: { rule: number; count: number } | null) => void
  /** The review's remarks on events, marked on the timeline and edited in the inspector. */
  remarks: Remark[]
  onRemarksChange: (remarks: Remark[]) => void
}) {
  const [error, setError] = useState<string | null>(null)
  const [warnings, setWarnings] = useState<Violation[]>([])
  const animator = useRef<PatternAnimatorRef>(null)
  // Each build: the hands' period it has, and a count so the comparison puts
  // the rebuilt animation back at the frame shown.
  const [pathBeats, setPathBeats] = useState<number | null>(null)
  const [builds, setBuilds] = useState(0)
  const onWarnings = useCallback((w: Violation[]) => {
    setWarnings(w)
    setPathBeats(animator.current?.timing()?.pathBeats ?? null)
    setBuilds((b) => b + 1)
  }, [])
  const [compareOn, setCompareOn] = useLocalStorage({
    key: 'loj-review-compare',
    defaultValue: false,
  })
  const cmp = useGifCompare(gif, compareOn, animator, pathBeats, builds)
  // The lines the balls trace, coloured by orbit: they help to read a
  // pattern and get in the way of watching the arms.
  const [pathsOn, setPathsOn] = useLocalStorage({ key: 'loj-review-paths', defaultValue: true })
  // The hands' paths flat in one view (HandPathPlot), from the sim the animator built.
  const [handPathsOn, setHandPathsOn] = useLocalStorage({
    key: 'loj-review-hand-paths',
    defaultValue: true,
  })
  const [sim, setSim] = useState<Sim | null>(null)
  const beatNow = useCallback(() => animator.current?.timing()?.beat ?? null, [])
  const layers = useMemo(() => layersWith(pathsOn), [pathsOn])
  const canvasRef = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const g = cmp.frames
    if (g) canvasRef.current?.getContext('2d')?.drawImage(g.frames[cmp.frame], 0, 0)
  }, [cmp.frames, cmp.frame])
  // The stage changes width: frame the camera on the pattern again once it has.
  useEffect(() => {
    const raf = requestAnimationFrame(() => animator.current?.resetCamera())
    return () => cancelAnimationFrame(raf)
  }, [compareOn])
  // Comma and full stop step both a frame, unless a field has the keys.
  const { step } = cmp
  useEffect(() => {
    if (!compareOn) return
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el?.closest('input, textarea, select, [contenteditable="true"]')) return
      if (e.key === ',') step(-1)
      if (e.key === '.') step(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [compareOn, step])
  const [selected, setSelected] = useState<ChoreoPointRef | null>(null)
  // Editing both hands as mirror images (ChoreoEditorPanel), and the
  // pattern's full period, for giving each event a slot of its own.
  // on by default where the pattern is symmetric; null until the user says otherwise
  const [mirror, setMirror] = useState<boolean | null>(null)
  const [fullPeriod, setFullPeriod] = useState<number | undefined>(undefined)
  const [patternThrows, setPatternThrows] = useState<SimThrow[] | undefined>(undefined)
  // The events on a timeline under the animation (EventTimeline): picking one
  // pauses the animation at its throw.
  const [simInput, setSimInput] = useState<SimInput | null>(null)
  const timeline = useMemo(
    () => (sim && simInput ? timelineFromSim(sim, simInput) : null),
    [sim, simInput],
  )
  const [selectedEvent, setSelectedEvent] = useState<string | null>(null)
  const [paused, setPaused] = useState(false)
  const symmetry = symmetryOf(editDoc, patternThrows, mirror)
  const choreoEdit = useMemo<ChoreoEditState | undefined>(
    () =>
      editDoc
        ? {
            doc: editDoc,
            selected,
            onChange: (next, changed) => {
              onEdit(withMirror(next, changed, symmetry.on, symmetry.shift))
              setSelected(changed)
            },
          }
        : undefined,
    [editDoc, selected, onEdit, symmetry.on, symmetry.shift],
  )
  const styles = useMemo(() => throwStylesOf(settings), [settings])
  // The picked event in the inspector (EventInspector): the spec rebuilt as
  // PatternAnimator builds it, to say what set each of its values.
  // The spec as PatternAnimator builds it, with the doc it came from, to say
  // what set each value (the inspector) and what a rule touches (the timeline).
  const compiled = useMemo(() => {
    if (!sim || !simInput) return null
    const motion: MotionSettings = editDoc
      ? { choreo: editDoc, styles, rules: settings.rules }
      : {
          preset: settings.preset,
          choreo: settings.choreo ?? undefined,
          modifiers: settings.modifiers,
          styles,
          rules: settings.rules,
        }
    return {
      sim,
      input: simInput,
      motion,
      doc: docOf(motion, simInput.fullPeriod),
      spec: specFor(simInput, motion),
      trickRules: settings.rules.length,
    }
  }, [sim, simInput, editDoc, styles, settings])
  // the animation with a rule added, for the library grid's pictures
  const previewOf = useCallback(
    (rule: Rule) =>
      compiled
        ? buildSim(compiled.input, {
            dwellBeats: dwellPctToBeats(settings.dwellPct),
            spec: specFor(compiled.input, {
              ...compiled.motion,
              rules: [...(compiled.motion.rules ?? []), rule],
            }),
            tempo: settings.tempo,
          }).sim
        : null,
    [compiled, settings.dwellPct, settings.tempo],
  )
  const inspected = useMemo(() => {
    const picked = timeline?.events.find((e) => e.id === selectedEvent)
    return picked && compiled ? inspectEvent(picked, compiled) : null
  }, [timeline, selectedEvent, compiled])
  // the events with a remark, and the picked one's remarks (with their place in the list)
  const marked = useMemo(
    () =>
      timeline && compiled
        ? new Set(
            timeline.events
              .filter((e) => remarks.some((r) => isAt(e, r.at, compiled)))
              .flatMap((e) => [e.id, `${e.id}~`]),
          )
        : undefined,
    [timeline, compiled, remarks],
  )
  const pickedEvent = timeline?.events.find((e) => e.id === selectedEvent)
  const pickedAt = pickedEvent && compiled ? addressOf(pickedEvent, compiled) : null
  const pickedRemarks =
    pickedEvent && compiled
      ? remarks.flatMap((r, i) => (isAt(pickedEvent, r.at, compiled) ? [{ r, i }] : []))
      : []
  const highlighted = useMemo(
    () =>
      hoveredRule !== null && timeline && compiled
        ? eventsTouchedBy(hoveredRule, timeline.events, compiled)
        : undefined,
    [hoveredRule, timeline, compiled],
  )
  useEffect(() => {
    onTouches(
      hoveredRule !== null && highlighted ? { rule: hoveredRule, count: highlighted.size } : null,
    )
  }, [hoveredRule, highlighted, onTouches])
  const prop = useMemo<PropStyle>(
    () => ({
      type: settings.prop,
      ringSpin: { axis: 'x', reverse: false },
      clubSpin: { axis: 'x', reverse: false },
      colors: animatorPropColors,
      overrides: {},
    }),
    [settings.prop],
  )
  const colorScheme = useComputedColorScheme('dark')
  const bodyColor = useMantineBodyColor()
  const kinds = [...new Set(warnings.map((w) => w.kind))]

  return (
    <Stack gap="xs">
      <Box h={STAGE_HEIGHT} style={{ display: 'flex', gap: 'var(--mantine-spacing-xs)' }}>
        <Box pos="relative" h="100%" style={{ flex: 1, minWidth: 0 }}>
          <PatternAnimator
            ref={animator}
            figureUrl={AVATAR_URL}
            pattern={siteswap}
            preset={settings.preset}
            choreo={settings.choreo ?? undefined}
            rules={settings.rules}
            modifiers={settings.modifiers}
            choreoEdit={choreoEdit}
            dwellPct={settings.dwellPct}
            tempo={settings.tempo}
            speed={settings.speed}
            styles={styles}
            playing={!compareOn && !paused}
            layers={layers}
            prop={prop}
            palette={animatorPalette}
            overlay={false}
            background={bodyColor}
            dark={colorScheme === 'dark'}
            onError={setError}
            onWarnings={onWarnings}
            onSim={(built, input) => {
              setSim(built)
              setFullPeriod(input?.fullPeriod)
              setPatternThrows(input?.throws)
              setSimInput(input ?? null)
            }}
          />
        </Box>
        {compareOn ? (
          <Box h="100%" style={{ flex: 1, minWidth: 0, display: 'flex', justifyContent: 'center' }}>
            {cmp.frames ? (
              <canvas
                ref={canvasRef}
                role="img"
                aria-label="The Library of Juggling GIF"
                width={cmp.frames.width}
                height={cmp.frames.height}
                style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
              />
            ) : (
              <img
                src={gif}
                alt="The Library of Juggling GIF"
                style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
              />
            )}
          </Box>
        ) : null}
      </Box>
      {error ? <Text c="dimmed">The animator can't draw it: {error}</Text> : null}
      {editDoc ? (
        <ChoreoEditorPanel
          doc={editDoc}
          selected={selected}
          onChange={(next, sel) => {
            onEdit(next)
            setSelected(sel)
          }}
          mirror={symmetry.on}
          onMirrorChange={setMirror}
          fullPeriod={fullPeriod}
          throws={patternThrows}
        />
      ) : null}
      {timeline && !compareOn ? (
        <Stack gap={4}>
          <Group gap="xs">
            <ActionIcon
              variant="default"
              aria-label={paused ? 'Play the animation' : 'Pause the animation'}
              onClick={() => setPaused((p) => !p)}
            >
              {paused ? <PlayIcon size={16} /> : <PauseIcon size={16} />}
            </ActionIcon>
            <Text size="sm" fw={500}>
              Timeline
            </Text>
          </Group>
          <EventTimeline
            model={timeline}
            beatNow={beatNow}
            selected={selectedEvent}
            highlighted={highlighted}
            marked={marked}
            onSelect={(e) => {
              setSelectedEvent(e.id)
              setPaused(true)
            }}
            onSeek={(beat) => animator.current?.seekBeats(beat)}
          />
          {inspected ? (
            <EventInspector
              event={inspected}
              onAddRule={onAddRule}
              previewOf={previewOf}
              tempo={settings.tempo}
              remarks={pickedRemarks.map(({ r }) => r.text)}
              onAddRemark={(text) =>
                pickedAt && onRemarksChange([...remarks, { at: pickedAt, text }])
              }
              onRemoveRemark={(k) =>
                onRemarksChange(remarks.filter((_, i) => i !== pickedRemarks[k]?.i))
              }
            />
          ) : null}
        </Stack>
      ) : null}
      {handPathsOn && sim ? (
        <HandPathPlot sim={sim} tempo={settings.tempo} beatNow={beatNow} />
      ) : null}
      <Group gap="xs" justify="space-between">
        <Group gap="xs">
          {kinds.map((k) => (
            <Text key={k} size="xs" c={warningColor}>
              {k}
            </Text>
          ))}
        </Group>
        <Group gap="xs">
          <Button
            size="xs"
            variant={pathsOn ? 'filled' : 'default'}
            aria-pressed={pathsOn}
            onClick={() => setPathsOn((on) => !on)}
          >
            Ball paths
          </Button>
          <Button
            size="xs"
            variant={handPathsOn ? 'filled' : 'default'}
            aria-pressed={handPathsOn}
            onClick={() => setHandPathsOn((on) => !on)}
          >
            Hand paths
          </Button>
          <Button
            size="xs"
            variant={compareOn ? 'filled' : 'default'}
            aria-pressed={compareOn}
            onClick={() => setCompareOn((on) => !on)}
          >
            Compare with the GIF
          </Button>
        </Group>
      </Group>
      {compareOn ? (
        <Stack gap={4}>
          {cmp.error ? (
            <Text size="sm" c={dangerColor}>
              Can&apos;t step through the GIF: {cmp.error}
            </Text>
          ) : !cmp.frames ? (
            <Text size="sm" c="dimmed">
              Loading the GIF&hellip;
            </Text>
          ) : (
            <>
              <Group gap="sm" align="end">
                <Group gap={4} wrap="nowrap">
                  <ActionIcon
                    variant="default"
                    aria-label="Both a frame back"
                    onClick={() => cmp.step(-1)}
                  >
                    <FrameBackIcon size={16} />
                  </ActionIcon>
                  <ActionIcon
                    variant="default"
                    aria-label={cmp.playing ? 'Pause both' : 'Play both'}
                    onClick={() => cmp.setPlaying((p) => !p)}
                  >
                    {cmp.playing ? <PauseIcon size={16} /> : <PlayIcon size={16} />}
                  </ActionIcon>
                  <ActionIcon
                    variant="default"
                    aria-label="Both a frame forward"
                    onClick={() => cmp.step(1)}
                  >
                    <FrameForwardIcon size={16} />
                  </ActionIcon>
                </Group>
                <Text size="sm" style={{ fontVariantNumeric: 'tabular-nums' }}>
                  Frame {cmp.frame + 1} of {cmp.count}, beat {cmp.beat.toFixed(2)} of {cmp.beats}
                </Text>
                <NumberInput
                  label="GIF loop, beats"
                  size="xs"
                  w={120}
                  min={0.5}
                  step={1}
                  decimalScale={2}
                  value={cmp.beats}
                  onChange={(v) => typeof v === 'number' && v > 0 && cmp.setLoopBeats(v)}
                />
                <NumberInput
                  label="Animator offset, beats"
                  size="xs"
                  w={150}
                  step={Math.round((cmp.beats / cmp.count) * 1000) / 1000}
                  decimalScale={3}
                  value={cmp.offset}
                  onChange={(v) => typeof v === 'number' && cmp.setOffset(v)}
                />
              </Group>
              <Slider
                aria-label="GIF frame"
                min={0}
                max={cmp.count - 1}
                value={cmp.frame}
                onChange={(f) => {
                  cmp.setPlaying(false)
                  cmp.setFrame(f)
                }}
                label={null}
              />
            </>
          )}
          <Text size="xs" c="dimmed">
            Comma and full stop step both a frame. The GIF loop is how many beats the GIF shows
            before it repeats (the hands&apos; period by default); the offset moves our animation to
            line up with the GIF&apos;s first frame, a frame at a time with its arrows.
          </Text>
        </Stack>
      ) : null}
    </Stack>
  )
}

/** The editor for one trick: its animation while it plays, and its review, saved together. */
function TrickReview({
  trick,
  entry,
  canSave,
  onSaved,
}: {
  trick: Trick
  entry: Entry
  /** Whether the server's dev routes are there to save into. */
  canSave: boolean
  onSaved: (entry: Entry) => void
}) {
  const [settings, setSettings] = useState(() => fromTrickAnimation(entry))
  // The trick's own movement while it is edited: it takes in the modifiers,
  // and stays the trick's own once the editor is closed.
  const [editDoc, setEditDoc] = useState<EventChoreo | null>(null)
  // the rule hovered in the rules panel, and how many events it touches (lit on the timeline)
  const [hoveredRule, setHoveredRule] = useState<number | null>(null)
  const [touches, setTouches] = useState<{ rule: number; count: number } | null>(null)
  const [status, setStatus] = useState<Status>(statusOf(entry))
  const [comment, setComment] = useState(entry.comment ?? '')
  const [remarks, setRemarks] = useState<Remark[]>(entry.remarks ?? [])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const toggleEditor = () => {
    if (editDoc) {
      setSettings((s) => ({ ...s, choreo: editDoc }))
      setEditDoc(null)
    } else {
      setEditDoc(movementOf(settings))
      setSettings((s) => ({ ...s, modifiers: [] }))
    }
  }
  const usePreset = () => {
    setEditDoc(null)
    setSettings((s) => ({ ...s, choreo: null }))
  }
  // The movement read from the trick's Library of Juggling GIF, put in the
  // editor to correct; what was read, or why it could not be.
  const [gifRead, setGifRead] = useState<{ reading: boolean; note?: string; error?: string }>({
    reading: false,
  })
  const readGif = async () => {
    if (!trick.siteswap) return
    setGifRead({ reading: true })
    try {
      const gif = await decodeGif(trick.gif)
      const delays = [...gif.delays].sort((a, b) => a - b)
      const read = readJugglingGif(
        gif.frames.map(pixelsOf),
        delays[Math.floor(delays.length / 2)] / 1000,
        trick.siteswap,
      )
      const { min, max } = ANIMATOR_RANGES.tempo
      setSettings((s) => ({
        ...s,
        modifiers: [],
        dwellPct: read.dwellPct,
        tempo: Math.min(max, Math.max(min, read.tempo)),
      }))
      setEditDoc(read.doc)
      setGifRead({
        reading: false,
        note:
          `Read from the GIF: ${read.balls} balls, ${read.tempo} beats a second (the GIF plays ` +
          `${read.slowdown} times slower). ` +
          (read.offBeat
            ? `Its throws land off the beats of ${trick.siteswap}: the wrong siteswap, or a misread. `
            : '') +
          "A GIF doesn't show depth or the empty hand's way between a throw and the next catch.",
      })
    } catch (err) {
      setGifRead({ reading: false, error: `Can't read the GIF: ${(err as Error).message}` })
    }
  }

  const next = entryOf(
    entry,
    { ...settings, choreo: editDoc ?? settings.choreo },
    status,
    comment,
    remarks,
  )
  const changed = JSON.stringify(next) !== JSON.stringify(entry)
  const presets = trick.siteswap ? presetsFor(trick.siteswap) : []

  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      const res = await fetch(LOJ_REVIEW_PATH, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: trick.slug, entry: next }),
      })
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { detail?: string }
        throw new Error(body.detail ?? `${res.status} ${res.statusText}`)
      }
      onSaved(next)
    } catch (err) {
      setError(
        `Not saved: ${(err as Error).message}. Saving needs the server's dev routes (make run).`,
      )
    } finally {
      setSaving(false)
    }
  }
  const reset = () => {
    setSettings(fromTrickAnimation(entry))
    setEditDoc(null)
    setStatus(statusOf(entry))
    setComment(entry.comment ?? '')
    setRemarks(entry.remarks ?? [])
    setError(null)
  }

  return (
    <Stack gap="sm">
      {trick.siteswap ? (
        <TrickAnimationView
          siteswap={trick.siteswap}
          gif={trick.gif}
          settings={settings}
          editDoc={editDoc}
          onEdit={setEditDoc}
          onAddRule={(rule) => setSettings((s) => ({ ...s, rules: [...s.rules, rule] }))}
          hoveredRule={hoveredRule}
          onTouches={setTouches}
          remarks={remarks}
          onRemarksChange={setRemarks}
        />
      ) : (
        <Text c="dimmed">No siteswap in the data, so nothing to animate.</Text>
      )}

      {trick.siteswap ? (
        <Grid gap="sm" align="end">
          <Grid.Col span={{ base: 12, sm: 5 }}>
            <Select
              label="Preset"
              data={presets}
              value={settings.preset}
              onChange={(v) => {
                if (!v) return
                setEditDoc(null)
                setSettings((s) => ({ ...withPreset(s, v), choreo: null }))
              }}
              allowDeselect={false}
              searchable
            />
          </Grid.Col>
          <Grid.Col span={{ base: 8, sm: 4 }}>
            <Text size="sm" fw={500}>
              Dwell {Math.round(settings.dwellPct)}%
            </Text>
            <Slider
              aria-label="Dwell"
              min={ANIMATOR_RANGES.dwellPct.min}
              max={ANIMATOR_RANGES.dwellPct.max}
              value={settings.dwellPct}
              onChange={(v) => setSettings((s) => ({ ...s, dwellPct: v }))}
              label={null}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 4, sm: 3 }}>
            <NumberInput
              label="Tempo"
              min={ANIMATOR_RANGES.tempo.min}
              max={ANIMATOR_RANGES.tempo.max}
              step={0.1}
              decimalScale={1}
              value={settings.tempo}
              onChange={(v) => typeof v === 'number' && setSettings((s) => ({ ...s, tempo: v }))}
            />
          </Grid.Col>
          <Grid.Col span={12}>
            <Group gap="xs" justify="space-between">
              {/* the editor's movement has them drawn in */}
              <Chip.Group
                multiple
                value={settings.modifiers}
                onChange={(v) => setSettings((s) => ({ ...s, modifiers: cleanModifiers(v) }))}
              >
                <Group gap={4}>
                  {Object.entries(MODIFIERS).map(([key, m]) => (
                    <Tooltip key={key} label={m.note} multiline w={240}>
                      <Chip value={key} size="xs" disabled={editDoc !== null}>
                        {m.label}
                      </Chip>
                    </Tooltip>
                  ))}
                </Group>
              </Chip.Group>
              <Group gap="xs">
                {editDoc || settings.choreo ? (
                  <Button size="xs" variant="default" onClick={usePreset}>
                    Use the preset
                  </Button>
                ) : null}
                <Button
                  size="xs"
                  variant="default"
                  loading={gifRead.reading}
                  onClick={() => void readGif()}
                >
                  Read the GIF
                </Button>
                <Button
                  size="xs"
                  variant={editDoc ? 'filled' : 'default'}
                  leftSection={<EditIcon size={14} />}
                  aria-pressed={editDoc !== null}
                  onClick={toggleEditor}
                >
                  {editDoc ? 'Done editing' : 'Edit the movement'}
                </Button>
              </Group>
            </Group>
            {editDoc ? (
              <Text size="xs" c="dimmed" mt={4}>
                Drag the points in the scene: green throws, red catches, amber the way holding the
                prop, grey the way empty. The movement becomes the trick&apos;s own.
              </Text>
            ) : settings.choreo ? (
              <Text size="xs" c="dimmed" mt={4}>
                The trick has its own movement, edited from {settings.preset}.
              </Text>
            ) : null}
            {gifRead.note ? (
              <Text size="xs" c="dimmed" mt={4}>
                {gifRead.note}
              </Text>
            ) : null}
            {gifRead.error ? (
              <Text size="xs" c={dangerColor} mt={4}>
                {gifRead.error}
              </Text>
            ) : null}
          </Grid.Col>
          <Grid.Col span={12}>
            <Text size="sm" fw={500} mb={4}>
              Moves on chosen throws
            </Text>
            <ChoreoRulesPanel
              rules={settings.rules}
              onChange={(rules) => setSettings((s) => ({ ...s, rules }))}
              onHover={setHoveredRule}
              touches={touches}
            />
          </Grid.Col>
        </Grid>
      ) : null}

      <SegmentedControl
        aria-label="Review"
        data={STATUS_OPTIONS}
        value={status}
        onChange={(v) => setStatus(v as Status)}
      />
      <Textarea
        label="What is wrong"
        placeholder="What the animation gets wrong, or what it still needs"
        autosize
        minRows={2}
        value={comment}
        onChange={(e) => setComment(e.currentTarget.value)}
      />
      <Group gap="xs">
        <Button onClick={() => void save()} loading={saving} disabled={!changed || !canSave}>
          Save
        </Button>
        <Button variant="default" onClick={reset} disabled={!changed}>
          Reset
        </Button>
        {error ? (
          <Text size="sm" c={dangerColor}>
            {error}
          </Text>
        ) : null}
      </Group>
    </Stack>
  )
}

/**
 * Whether the server's dev routes answer, after loading the data from them
 * into ENTRIES: null while asking.
 */
function useReviewData() {
  const [live, setLive] = useState<boolean | null>(null)
  useEffect(() => {
    let gone = false
    fetch(LOJ_REVIEW_PATH)
      .then(async (res) => {
        if (!res.ok) throw new Error(res.statusText)
        const data = (await res.json()) as { tricks: Record<string, Entry> }
        Object.assign(ENTRIES, data.tricks)
        if (!gone) setLive(true)
      })
      .catch(() => !gone && setLive(false))
    return () => {
      gone = true
    }
  }, [])
  return live
}

export default function AnimationReview() {
  const [filter, setFilter] = useLocalStorage({ key: 'loj-review-filter', defaultValue: 'all' })
  const [query, setQuery] = useState('')
  const [, setSaves] = useState(0)
  const live = useReviewData()
  // the trick in the URL, so a link points at it
  const [current, setCurrent] = useUrlState('animationReviewTrick', TRICKS[0].slug)

  // ENTRIES changes once the server's data is in (live), so this is worked out on each render
  const keep = (FILTERS.find((f) => f.value === filter) ?? FILTERS[0]).keep
  const q = query.trim().toLowerCase()
  const shown = TRICKS.filter(
    (t) => keep(ENTRIES[t.slug]) && (!q || t.name.toLowerCase().includes(q)),
  )

  const index = shown.findIndex((t) => t.slug === current)
  const trick = shown[index] ?? shown[0]
  const step = (dir: 1 | -1) => {
    if (!shown.length) return
    const at = Math.max(index, 0)
    setCurrent(shown[(at + dir + shown.length) % shown.length].slug)
  }

  // Left and right step through the list, unless a field has the keys.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el?.closest('input, textarea, select, [contenteditable="true"], [role="slider"]')) return
      if (e.key === 'ArrowRight') step(1)
      if (e.key === 'ArrowLeft') step(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const count = (s: Status) => TRICKS.filter((t) => statusOf(ENTRIES[t.slug]) === s).length
  const entry = trick ? ENTRIES[trick.slug] : undefined
  const status = entry ? statusOf(entry) : 'unreviewed'

  return (
    // full width (the app shows it fullBleed): the animation, its GIF and the editors side by side
    <Box p="md">
      <Title order={2} mb="xs">
        Animation review
      </Title>
      <Grid gap="md">
        <Grid.Col span={{ base: 12, sm: 4, lg: 3 }}>
          <Stack gap="xs">
            <Text size="sm" c="dimmed">
              {count('approved')} approved, {count('wrong')} wrong, {count('unreviewed')} to go.
              Left and right arrows step through the list.
            </Text>
            {live === false ? (
              <Text size="sm" c={warningColor}>
                The server&apos;s dev routes don&apos;t answer, so this is the data the app was
                built with, and saving is off. Start the server with <Code>make run</Code>.
              </Text>
            ) : null}
            <Select
              aria-label="Show"
              data={FILTERS.map(({ value, label }) => ({ value, label }))}
              value={filter}
              onChange={(v) => setFilter(v ?? 'all')}
              allowDeselect={false}
            />
            <TextInput
              aria-label="Search tricks"
              placeholder="Search tricks"
              leftSection={<SearchIcon size={14} />}
              value={query}
              onChange={(e) => setQuery(e.currentTarget.value)}
            />
            <Text size="xs" c="dimmed">
              {shown.length} tricks
            </Text>
            <ScrollArea h={{ base: 200, sm: 560 }} type="auto">
              {shown.map((t) => {
                const s = statusOf(ENTRIES[t.slug])
                return (
                  <NavLink
                    key={t.slug}
                    active={t.slug === trick?.slug}
                    label={t.name}
                    description={`${t.props} balls, ${t.siteswap ?? 'no siteswap'}`}
                    rightSection={
                      s === 'approved' ? (
                        <DoneIcon size={14} aria-label="Approved" />
                      ) : s === 'wrong' ? (
                        <WarningIcon size={14} aria-label="Wrong" />
                      ) : null
                    }
                    onClick={() => setCurrent(t.slug)}
                  />
                )
              })}
            </ScrollArea>
          </Stack>
        </Grid.Col>

        <Grid.Col span={{ base: 12, sm: 8, lg: 9 }}>
          {trick && entry ? (
            <Stack gap="sm">
              <Group justify="space-between" wrap="nowrap">
                <Title order={3}>{trick.name}</Title>
                <Group gap={4} wrap="nowrap">
                  <ActionIcon
                    variant="default"
                    aria-label="Previous trick"
                    onClick={() => step(-1)}
                  >
                    <PreviousIcon size={16} />
                  </ActionIcon>
                  <ActionIcon variant="default" aria-label="Next trick" onClick={() => step(1)}>
                    <NextIcon size={16} />
                  </ActionIcon>
                </Group>
              </Group>
              <Group gap="xs">
                <Code>{trick.siteswap ?? 'no siteswap'}</Code>
                <Text size="sm">{trick.props} balls</Text>
                <Anchor href={trick.url} target="_blank" rel="noreferrer" size="sm">
                  Library of Juggling page
                </Anchor>
                {status === 'approved' ? (
                  <Text size="sm" c={achievedColor}>
                    Approved
                  </Text>
                ) : null}
                {status === 'wrong' ? (
                  <Text size="sm" c={dangerColor}>
                    Wrong
                  </Text>
                ) : null}
              </Group>

              {/* Keyed by the saved entry too, so a save (which reloads the data) starts it afresh. */}
              <TrickReview
                key={`${trick.slug} ${JSON.stringify(entry)}`}
                trick={trick}
                entry={entry}
                canSave={live === true}
                onSaved={(saved) => {
                  ENTRIES[trick.slug] = saved
                  setSaves((n) => n + 1)
                }}
              />

              <Stack gap={4}>
                <Text size="sm" fw={600}>
                  Needs
                </Text>
                {entry.needs.length ? (
                  entry.needs.map((need) => (
                    <Text key={need} size="sm">
                      <Code>{need}</Code> {NEEDS[need]}
                    </Text>
                  ))
                ) : (
                  <Text size="sm" c="dimmed">
                    Nothing: the siteswap with the default hands is the trick.
                  </Text>
                )}
                {entry.note ? (
                  <Text size="sm">
                    <Text span fw={600}>
                      Note:{' '}
                    </Text>
                    {entry.note}
                  </Text>
                ) : null}
              </Stack>
            </Stack>
          ) : (
            <Text c="dimmed">No trick matches.</Text>
          )}
        </Grid.Col>
      </Grid>
    </Box>
  )
}
