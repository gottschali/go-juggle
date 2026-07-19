// go-juggle animator -- dev harness (M2 rebuild, M5 UX polish pass)
// Dev-only route mounting @gojuggle/animator-react's <PatternAnimator> with a
// persistent top toolbar (pattern/preset/tempo/speed/dwell -- the primary
// controls) plus a settings popover (layers/view -- secondary) and a bottom
// transport bar. The engine/rig/scene code that used to live inline here
// (rev 2 prototype) moved to the @gojuggle/animator-* packages at M2
// (docs/ANIMATOR_WORKPLAN.md) -- this file only owns app chrome.

import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  ActionIcon,
  Alert,
  Button,
  Chip,
  Divider,
  Group,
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
import { PersonSimpleWalkIcon } from '@phosphor-icons/react/dist/icons/PersonSimpleWalk'
import { PlayIcon } from '@phosphor-icons/react/dist/icons/Play'
import { SkipBackIcon } from '@phosphor-icons/react/dist/icons/SkipBack'
import { SkipForwardIcon } from '@phosphor-icons/react/dist/icons/SkipForward'
import { SpeedometerIcon } from '@phosphor-icons/react/dist/icons/Speedometer'
import { ThermometerColdIcon } from '@phosphor-icons/react/dist/icons/ThermometerCold'
import { ThermometerHotIcon } from '@phosphor-icons/react/dist/icons/ThermometerHot'
import { PatternAnimator, dwellBeatsToPct, type PatternAnimatorRef } from '@gojuggle/animator-react'
import { PRESETS } from '@gojuggle/animator-presets'
import type { Violation } from '@gojuggle/animator-core'
import type { Layers } from '@gojuggle/animator-three'
import { useMantineBodyColor } from '../hooks/useMantineBodyColor'

const QUICK_PATTERNS = ['3', '42', '441', '531', '51', '97531']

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
            <Select
              size="xs"
              w={170}
              value={preset}
              onChange={(v) => v && choosePreset(v)}
              allowDeselect={false}
              data={Object.entries(PRESETS).map(([k, v]) => ({ value: k, label: v.label }))}
            />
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
      />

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
