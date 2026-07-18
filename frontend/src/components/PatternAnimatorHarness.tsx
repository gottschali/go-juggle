// go-juggle animator -- dev harness (M2 rebuild)
// Dev-only route mounting @gojuggle/animator-react's <PatternAnimator> with a
// Mantine settings popover + transport bar. The engine/rig/scene code that
// used to live inline here (rev 2 prototype) moved to the @gojuggle/animator-*
// packages at M2 (docs/ANIMATOR_WORKPLAN.md) -- this file now only owns app
// chrome: pattern/preset/dwell/tempo controls, layer toggles, and playback.

import { useEffect, useRef, useState } from 'react'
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
} from '@mantine/core'
import { GearIcon } from '@phosphor-icons/react/dist/icons/Gear'
import { PauseIcon } from '@phosphor-icons/react/dist/icons/Pause'
import { PlayIcon } from '@phosphor-icons/react/dist/icons/Play'
import { SkipBackIcon } from '@phosphor-icons/react/dist/icons/SkipBack'
import { SkipForwardIcon } from '@phosphor-icons/react/dist/icons/SkipForward'
import { PatternAnimator, type PatternAnimatorRef } from '@gojuggle/animator-react'
import { PRESETS } from '@gojuggle/animator-presets'
import type { Layers } from '@gojuggle/animator-three'

const QUICK_PATTERNS = ['3', '42', '441', '531', '51', '97531']

// URL param defaults; params at these values are dropped from the URL
const DEFAULTS = { ss: '531', preset: 'cascade', dwell: 1.3, tempo: 4.0 }

const paramNumber = (raw: string | null, min: number, max: number, fallback: number) => {
  const v = raw === null ? NaN : Number(raw)
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback
}

export function PatternAnimatorHarness() {
  const animatorRef = useRef<PatternAnimatorRef>(null)

  // Harness state is shareable via URL params (?ss=531&preset=factory&
  // dwell=1.3&tempo=4) -- the M3 dev-loop requirement, served by this
  // harness rather than a separate bare page.
  const [searchParams, setSearchParams] = useSearchParams()
  const initialSs = searchParams.get('ss') ?? DEFAULTS.ss
  const [ssText, setSsText] = useState(initialSs)
  const [applied, setApplied] = useState(initialSs)
  const [preset, setPreset] = useState(() => {
    const p = searchParams.get('preset')
    return p !== null && p in PRESETS ? p : DEFAULTS.preset
  })
  const [dwell, setDwell] = useState(() => paramNumber(searchParams.get('dwell'), 0.4, 1.9, DEFAULTS.dwell))
  const [tempo, setTempo] = useState(() => paramNumber(searchParams.get('tempo'), 2, 6, DEFAULTS.tempo))
  const [playing, setPlaying] = useState(true)
  const [layers, setLayers] = useState<Layers>({
    props: true,
    hands: true,
    traces: true,
    body: true,
    floor: true,
  })
  const [follow, setFollow] = useState(true)
  const [overlay, setOverlay] = useState(false)
  const [error, setError] = useState<string | null>(null)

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
        sync('dwell', String(Math.round(dwell * 100) / 100), String(DEFAULTS.dwell))
        sync('tempo', String(Math.round(tempo * 10) / 10), String(DEFAULTS.tempo))
        return prev
      },
      { replace: true },
    )
  }, [applied, preset, dwell, tempo, setSearchParams])

  const choosePreset = (key: string) => {
    setPreset(key)
    const auto = PRESETS[key].auto
    if (auto) {
      if (auto.pattern) {
        setSsText(auto.pattern)
        setApplied(auto.pattern)
      }
      if (auto.dwell) setDwell(auto.dwell)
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

  return (
    <div style={{ position: 'relative', height: 'calc(100vh - 96px)' }}>
      <PatternAnimator
        ref={animatorRef}
        pattern={applied}
        preset={preset}
        dwell={dwell}
        tempo={tempo}
        playing={playing}
        layers={layers}
        follow={follow}
        overlay={overlay}
        onError={setError}
      />

      {error ? (
        <Alert
          color="red"
          title="Invalid pattern"
          style={{ position: 'absolute', top: 12, left: 12, maxWidth: 320, zIndex: 10 }}
        >
          {error}
        </Alert>
      ) : null}

      <Popover width={320} position="bottom-end" withArrow shadow="md">
        <Popover.Target>
          <Tooltip label="Animator settings">
            <ActionIcon
              size="lg"
              variant="default"
              aria-label="Animator settings"
              style={{ position: 'absolute', top: 12, right: 12, zIndex: 10 }}
            >
              <GearIcon size={18} />
            </ActionIcon>
          </Tooltip>
        </Popover.Target>
        <Popover.Dropdown style={{ maxHeight: 'calc(100vh - 140px)', overflowY: 'auto' }}>
          <Stack gap="sm">
            <Title order={5}>Settings</Title>

            <Stack gap={4}>
              <Text size="xs" fw={600} tt="uppercase" c="dimmed">
                Siteswap pattern
              </Text>
              <Group gap="xs" wrap="nowrap">
                <TextInput
                  size="xs"
                  style={{ flex: 1 }}
                  value={ssText}
                  onChange={(e) => setSsText(e.currentTarget.value)}
                  onKeyDown={(e) => e.key === 'Enter' && setApplied(ssText)}
                />
                <Button size="xs" onClick={() => setApplied(ssText)}>
                  Apply
                </Button>
              </Group>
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
            </Stack>

            <Divider />

            <Stack gap={4}>
              <Text size="xs" fw={600} tt="uppercase" c="dimmed">
                Choreography
              </Text>
              <Select
                size="xs"
                value={preset}
                onChange={(v) => v && choosePreset(v)}
                allowDeselect={false}
                data={Object.entries(PRESETS).map(([k, v]) => ({ value: k, label: v.label }))}
              />
              {activePreset.note ? (
                <Text size="xs" c="dimmed" style={{ lineHeight: 1.4 }}>
                  {activePreset.note}
                </Text>
              ) : null}
            </Stack>

            <Divider />

            <Stack gap={2}>
              <Text size="xs" c="dimmed">
                Dwell: {dwell.toFixed(2)} beats
              </Text>
              <Slider size="xs" min={0.4} max={1.9} step={0.05} value={dwell} onChange={setDwell} label={null} />
            </Stack>
            <Stack gap={2}>
              <Text size="xs" c="dimmed">
                Tempo: {tempo.toFixed(1)} beats/s
              </Text>
              <Slider size="xs" min={2} max={6} step={0.1} value={tempo} onChange={setTempo} label={null} />
            </Stack>

            <Divider />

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
                <Switch
                  size="xs"
                  label="Overlay"
                  checked={overlay}
                  onChange={(e) => setOverlay(e.currentTarget.checked)}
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

      <Paper
        withBorder
        shadow="md"
        radius="xl"
        p={4}
        style={{ position: 'absolute', bottom: 16, left: '50%', transform: 'translateX(-50%)', zIndex: 10 }}
      >
        <Group gap={4}>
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
        </Group>
      </Paper>
    </div>
  )
}
