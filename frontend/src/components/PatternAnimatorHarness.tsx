// go-juggle animator -- dev harness (M2 rebuild, M5 UX polish pass)
// Dev-only route mounting @gojuggle/animator-react's <PatternAnimator> with a
// persistent top toolbar (pattern/preset/tempo/speed/dwell -- the primary
// controls) plus a settings popover (layers/view -- secondary) and a bottom
// transport bar. The engine/rig/scene code that used to live inline here
// (rev 2 prototype) moved to the @gojuggle/animator-* packages at M2
// (docs/ANIMATOR_WORKPLAN.md) -- this file only owns app chrome.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  ActionIcon,
  Alert,
  Button,
  Chip,
  CopyButton,
  Divider,
  Group,
  NumberInput,
  Paper,
  Popover,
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
import { CaretLeftIcon } from '@phosphor-icons/react/dist/icons/CaretLeft'
import { CaretRightIcon } from '@phosphor-icons/react/dist/icons/CaretRight'
import { CornersInIcon } from '@phosphor-icons/react/dist/icons/CornersIn'
import { CornersOutIcon } from '@phosphor-icons/react/dist/icons/CornersOut'
import { CrosshairIcon } from '@phosphor-icons/react/dist/icons/Crosshair'
import { GearIcon } from '@phosphor-icons/react/dist/icons/Gear'
import { HandGrabbingIcon } from '@phosphor-icons/react/dist/icons/HandGrabbing'
import { LightningIcon } from '@phosphor-icons/react/dist/icons/Lightning'
import { MetronomeIcon } from '@phosphor-icons/react/dist/icons/Metronome'
import { PaintBrushIcon } from '@phosphor-icons/react/dist/icons/PaintBrush'
import { PauseIcon } from '@phosphor-icons/react/dist/icons/Pause'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/icons/PencilSimple'
import { PersonSimpleWalkIcon } from '@phosphor-icons/react/dist/icons/PersonSimpleWalk'
import { PlayIcon } from '@phosphor-icons/react/dist/icons/Play'
import { SkipBackIcon } from '@phosphor-icons/react/dist/icons/SkipBack'
import { SkipForwardIcon } from '@phosphor-icons/react/dist/icons/SkipForward'
import { SpeedometerIcon } from '@phosphor-icons/react/dist/icons/Speedometer'
import { ThermometerColdIcon } from '@phosphor-icons/react/dist/icons/ThermometerCold'
import { ThermometerHotIcon } from '@phosphor-icons/react/dist/icons/ThermometerHot'
import {
  PatternAnimator,
  dwellBeatsToPct,
  withChoreoPoint,
  type ChoreoEditState,
  type ChoreoPointRef,
  type PatternAnimatorRef,
} from '@gojuggle/animator-react'
import { PRESETS } from '@gojuggle/animator-presets'
import { eventsFromChoreo, type EventChoreo, type Vec3, type Violation } from '@gojuggle/animator-core'
import type { Layers } from '@gojuggle/animator-three'
import { useMantineBodyColor } from '../hooks/useMantineBodyColor'

const QUICK_PATTERNS = ['3', '42', '441', '531', '51', '97531']

// Mirrors mount.ts's editor palette (EDITOR_KIND_COLORS / EDITOR_HAND_COLORS)
const EDITOR_LEGEND: { label: string; color: string }[] = [
  { label: 'throw', color: '#4ade80' },
  { label: 'catch', color: '#ef5350' },
  { label: 'carry via', color: '#ffb300' },
  { label: 'empty via', color: '#90a4ae' },
  { label: 'right-hand path', color: '#26c6da' },
  { label: 'left-hand path', color: '#ab47bc' },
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

// URL param defaults; params at these values are dropped from the URL
const DEFAULTS = { ss: '531', preset: 'cascade', dwellPct: 60, tempo: 4.0, speed: 0.75 }

const paramNumber = (raw: string | null, min: number, max: number, fallback: number) => {
  const v = raw === null ? NaN : Number(raw)
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback
}

export function PatternAnimatorHarness() {
  const animatorRef = useRef<PatternAnimatorRef>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const colorScheme = useComputedColorScheme('dark')
  const bodyColor = useMantineBodyColor()
  const [isFullscreen, setIsFullscreen] = useState(false)

  useEffect(() => {
    const onFullscreenChange = () => setIsFullscreen(document.fullscreenElement === stageRef.current)
    document.addEventListener('fullscreenchange', onFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange)
  }, [])

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen()
    else stageRef.current?.requestFullscreen()
  }

  // Harness state is shareable via URL params (?ss=531&preset=factory&
  // dwell=60&tempo=4&speed=1) -- the M3 dev-loop requirement, served by this
  // harness rather than a separate bare page.
  const [searchParams, setSearchParams] = useSearchParams()
  const initialSs = searchParams.get('ss') ?? DEFAULTS.ss
  const [ssText, setSsText] = useState(initialSs)
  const [applied, setApplied] = useState(initialSs)
  const [preset, setPreset] = useState(() => {
    const p = searchParams.get('preset')
    return p !== null && p in PRESETS ? p : DEFAULTS.preset
  })
  const [dwellPct, setDwellPct] = useState(() => paramNumber(searchParams.get('dwell'), 0, 100, DEFAULTS.dwellPct))
  const [tempo, setTempo] = useState(() => paramNumber(searchParams.get('tempo'), 2, 6, DEFAULTS.tempo))
  const [speed, setSpeed] = useState(() => paramNumber(searchParams.get('speed'), 0.1, 2, DEFAULTS.speed))
  const [playing, setPlaying] = useState(true)
  const [layers, setLayers] = useState<Layers>({
    props: true,
    hands: true,
    traces: true,
    body: true,
    floor: true,
  })
  const [follow, setFollow] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [warnings, setWarnings] = useState<Violation[]>([])
  // Choreography editor (dev tool): the editable EventChoreo document
  // (null = editor off) and the last-touched control point for the numeric
  // readout. Not URL-persisted -- the doc is too big for a query param.
  const [editDoc, setEditDoc] = useState<EventChoreo | null>(null)
  const [editSel, setEditSel] = useState<ChoreoPointRef | null>(null)

  const handleEditChange = useCallback((next: EventChoreo, changed: ChoreoPointRef) => {
    setEditDoc(next)
    setEditSel(changed)
  }, [])
  const choreoEdit = useMemo<ChoreoEditState | undefined>(
    () => (editDoc ? { doc: editDoc, onChange: handleEditChange } : undefined),
    [editDoc, handleEditChange],
  )
  const toggleEditor = () => {
    setEditSel(null)
    setEditDoc((cur) => (cur ? null : deriveEditDoc(preset)))
  }

  const selPos: Vec3 | undefined = useMemo(() => {
    if (!editDoc || !editSel) return undefined
    const ev = editDoc.events[editSel.hand]?.[editSel.slot]
    if (!ev) return undefined
    if (editSel.kind === 'thr' || editSel.kind === 'cat') return ev[editSel.kind]
    return ev[editSel.kind][editSel.index]
  }, [editDoc, editSel])
  const setSelAxis = (axis: 0 | 1 | 2, value: number | string) => {
    if (!editDoc || !editSel || !selPos || typeof value !== 'number' || !Number.isFinite(value)) return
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
        sync('ss', applied, DEFAULTS.ss)
        sync('preset', preset, DEFAULTS.preset)
        // slider steps can leave float residue; round before comparing/writing
        sync('dwell', String(Math.round(dwellPct)), String(DEFAULTS.dwellPct))
        sync('tempo', String(Math.round(tempo * 10) / 10), String(DEFAULTS.tempo))
        sync('speed', String(Math.round(speed * 100) / 100), String(DEFAULTS.speed))
        return prev
      },
      { replace: true },
    )
  }, [applied, preset, dwellPct, tempo, speed, setSearchParams])

  const choosePreset = (key: string) => {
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
    for (const w of warnings) counts.set(w.kind, (counts.get(w.kind) ?? 0) + 1)
    return [...counts.entries()].map(([kind, count]) => `${count} ${kind}`).join(', ')
  }, [warnings])

  return (
    <div style={{ height: 'calc(100vh - 96px)', display: 'flex', flexDirection: 'column' }}>
      {/* Normal document flow, not floated over the canvas: the toolbar can
          wrap to 2+ lines and grow when a warning/error alert appears, so it
          must claim real layout height -- overlaying it on the canvas (as
          the smaller gear icon + corner alerts did pre-M5) hides whatever
          the toolbar covers, which clipped tall throws' apexes (531's peak
          sat right behind the toolbar). The canvas area below gets the
          remaining flex space and resizes live via mount.ts's
          ResizeObserver. */}
      <Stack gap="xs" p="xs">
      <Paper withBorder shadow="md" radius="md" p="xs">
        <Group gap="md" wrap="wrap" align="flex-end">
          <Stack gap={4}>
            <Text size="xs" fw={600} tt="uppercase" c="dimmed">
              Siteswap pattern
            </Text>
            <Group gap="xs" wrap="nowrap">
              <TextInput
                size="xs"
                w={90}
                value={ssText}
                onChange={(e) => setSsText(e.currentTarget.value)}
                onKeyDown={(e) => e.key === 'Enter' && setApplied(ssText)}
              />
              <Button size="xs" onClick={() => setApplied(ssText)}>
                Apply
              </Button>
            </Group>
          </Stack>

          <Chip.Group
            value={applied}
            onChange={(v) => {
              if (typeof v !== 'string') return
              setSsText(v)
              setApplied(v)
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
                size="xs"
                w={170}
                value={preset}
                onChange={(v) => v && choosePreset(v)}
                allowDeselect={false}
                data={Object.entries(PRESETS).map(([k, v]) => ({ value: k, label: v.label }))}
              />
              <Tooltip label={editDoc ? 'Close choreography editor' : 'Edit choreography'}>
                <ActionIcon
                  size="lg"
                  variant={editDoc ? 'filled' : 'light'}
                  aria-label="Edit choreography"
                  aria-pressed={editDoc !== null}
                  onClick={toggleEditor}
                >
                  <PencilSimpleIcon size={16} />
                </ActionIcon>
              </Tooltip>
            </Group>
          </Stack>

          <Divider orientation="vertical" />

          <Stack gap={2} style={{ minWidth: 110 }}>
            <Group gap={4} wrap="nowrap">
              <MetronomeIcon size={13} />
              <Text size="xs" c="dimmed">
                Tempo: {tempo.toFixed(1)} beats/s
              </Text>
            </Group>
            <Slider size="xs" min={2} max={6} step={0.1} value={tempo} onChange={setTempo} label={null} />
          </Stack>

          <Stack gap={2} style={{ minWidth: 110 }}>
            <Group gap={4} wrap="nowrap">
              <SpeedometerIcon size={13} />
              <Text size="xs" c="dimmed">
                Speed: {speed.toFixed(2)}x
              </Text>
            </Group>
            <Slider size="xs" min={0.1} max={2} step={0.05} value={speed} onChange={setSpeed} label={null} />
          </Stack>
          <Tooltip label="Slow motion">
            <ActionIcon
              size="lg"
              variant={speed <= 0.25 ? 'filled' : 'light'}
              aria-label="Slow motion"
              aria-pressed={speed <= 0.25}
              onClick={() => setSpeed(0.25)}
            >
              <PersonSimpleWalkIcon size={16} />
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
              <LightningIcon size={16} />
            </ActionIcon>
          </Tooltip>

          <Stack gap={2} style={{ minWidth: 90 }}>
            <Group gap={4} wrap="nowrap">
              <HandGrabbingIcon size={13} />
              <Text size="xs" c="dimmed">
                Dwell: {dwellPct.toFixed(0)}%
              </Text>
            </Group>
            <Slider size="xs" min={0} max={100} step={1} value={dwellPct} onChange={setDwellPct} label={null} />
          </Stack>
          <Tooltip label="Hot potato (short dwell)">
            <ActionIcon
              size="lg"
              variant={dwellPct <= 15 ? 'filled' : 'light'}
              aria-label="Hot potato dwell"
              aria-pressed={dwellPct <= 15}
              onClick={() => setDwellPct(15)}
            >
              <ThermometerHotIcon size={16} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label="Cold potato (long dwell)">
            <ActionIcon
              size="lg"
              variant={dwellPct >= 90 ? 'filled' : 'light'}
              aria-label="Cold potato dwell"
              aria-pressed={dwellPct >= 90}
              onClick={() => setDwellPct(90)}
            >
              <ThermometerColdIcon size={16} />
            </ActionIcon>
          </Tooltip>

          <Popover width={280} position="bottom-end" withArrow shadow="md">
            <Popover.Target>
              <Tooltip label="Layers & view">
                <ActionIcon size="lg" variant="default" aria-label="Layers & view settings">
                  <GearIcon size={18} />
                </ActionIcon>
              </Tooltip>
            </Popover.Target>
            <Popover.Dropdown style={{ maxHeight: 'calc(100vh - 140px)', overflowY: 'auto' }}>
              <Stack gap="sm">
                <Title order={5}>Layers &amp; view</Title>

                {activePreset.note ? (
                  <Text size="xs" c="dimmed" style={{ lineHeight: 1.4 }}>
                    {activePreset.note}
                  </Text>
                ) : null}

                <Stack gap={6}>
                  <Text size="xs" fw={600} tt="uppercase" c="dimmed">
                    Layers
                  </Text>
                  <Chip.Group multiple value={activeLayerKeys} onChange={handleLayersChange}>
                    <Group gap={6}>
                      <Chip value="props" size="xs">Props</Chip>
                      <Chip value="hands" size="xs">Hands</Chip>
                      <Chip value="traces" size="xs">Traces</Chip>
                      <Chip value="body" size="xs">Body</Chip>
                      <Chip value="floor" size="xs">Floor</Chip>
                    </Group>
                  </Chip.Group>
                  <Group gap="md">
                    <Switch
                      size="xs"
                      label="Follow cam"
                      checked={follow}
                      onChange={(e) => setFollow(e.currentTarget.checked)}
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
                <Text size="xs" c="dimmed" style={{ lineHeight: 1.5 }}>
                  Drag orbit · shift/right-drag pan · wheel/pinch zoom · double-click reset.
                </Text>
              </Stack>
            </Popover.Dropdown>
          </Popover>
        </Group>
      </Paper>

      {error ? (
        <Alert color="red" title="Invalid pattern" style={{ maxWidth: 320, alignSelf: 'flex-start' }}>
          {error}
        </Alert>
      ) : null}

      {!error && warnings.length > 0 ? (
        <Alert color="yellow" title="Choreography warnings" style={{ maxWidth: 320, alignSelf: 'flex-start' }}>
          {warningSummary}
        </Alert>
      ) : null}
      </Stack>

      <div ref={stageRef} style={{ position: 'relative', flex: 1, minHeight: 0, background: bodyColor }}>
      <PatternAnimator
        ref={animatorRef}
        pattern={applied}
        preset={preset}
        dwellPct={dwellPct}
        tempo={tempo}
        speed={speed}
        playing={playing}
        layers={layers}
        follow={follow}
        overlay={false}
        background={bodyColor}
        dark={colorScheme === 'dark'}
        onError={setError}
        onWarnings={setWarnings}
        choreoEdit={choreoEdit}
      />

      {editDoc ? (
        <Paper
          withBorder
          shadow="md"
          radius="md"
          p="xs"
          style={{ position: 'absolute', top: 12, left: 12, zIndex: 10, width: 250 }}
        >
          <Stack gap={8}>
            <Text size="xs" fw={600} tt="uppercase" c="dimmed">
              Choreography editor
            </Text>
            <Text size="xs" c="dimmed" style={{ lineHeight: 1.4 }}>
              Drag a control point to move it in the camera-parallel plane; orbit the camera to reach
              the other axes. Faint path = empty hand.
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
              </Stack>
            ) : (
              <Text size="xs" c="dimmed">
                Click or drag a point to select it.
              </Text>
            )}
            <Group gap="xs">
              <CopyButton value={JSON.stringify(editDoc, null, 2)}>
                {({ copied, copy }) => (
                  <Button size="xs" variant="light" onClick={copy}>
                    {copied ? 'Copied' : 'Copy JSON'}
                  </Button>
                )}
              </CopyButton>
              <Button
                size="xs"
                variant="subtle"
                onClick={() => {
                  setEditSel(null)
                  setEditDoc(deriveEditDoc(preset))
                }}
              >
                Reset
              </Button>
            </Group>
          </Stack>
        </Paper>
      ) : null}

      <Paper
        withBorder
        shadow="md"
        radius="xl"
        p={4}
        style={{ position: 'absolute', bottom: 16, left: '50%', transform: 'translateX(-50%)', zIndex: 10 }}
      >
        <Group gap={4}>
          <Tooltip label="Step back one frame">
            <ActionIcon
              size="sm"
              variant="subtle"
              disabled={playing}
              aria-label="Step back one frame"
              onClick={() => animatorRef.current?.stepFrame(-1)}
            >
              <CaretLeftIcon size={14} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label="Step back one beat">
            <ActionIcon
              size="lg"
              variant="subtle"
              disabled={playing}
              aria-label="Step back one beat"
              onClick={() => animatorRef.current?.stepBeats(-1)}
            >
              <SkipBackIcon size={18} />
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
              variant="subtle"
              disabled={playing}
              aria-label="Step forward one beat"
              onClick={() => animatorRef.current?.stepBeats(1)}
            >
              <SkipForwardIcon size={18} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label="Step forward one frame">
            <ActionIcon
              size="sm"
              variant="subtle"
              disabled={playing}
              aria-label="Step forward one frame"
              onClick={() => animatorRef.current?.stepFrame(1)}
            >
              <CaretRightIcon size={14} />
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
              <PaintBrushIcon size={18} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label="Reset camera">
            <ActionIcon
              size="lg"
              variant="subtle"
              aria-label="Reset camera"
              onClick={() => animatorRef.current?.resetCamera()}
            >
              <CrosshairIcon size={18} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label={isFullscreen ? 'Exit full screen' : 'Full screen'}>
            <ActionIcon
              size="lg"
              variant="subtle"
              aria-label={isFullscreen ? 'Exit full screen' : 'Full screen'}
              onClick={toggleFullscreen}
            >
              {isFullscreen ? <CornersInIcon size={18} /> : <CornersOutIcon size={18} />}
            </ActionIcon>
          </Tooltip>
        </Group>
      </Paper>
      </div>
    </div>
  )
}
