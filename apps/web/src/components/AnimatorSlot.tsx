import {
  ActionIcon,
  Anchor,
  Box,
  Group,
  Popover,
  SegmentedControl,
  Select,
  Slider,
  Stack,
  Text,
  Title,
  Tooltip,
  useComputedColorScheme,
} from '@mantine/core'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatorIcon, PauseIcon, PlayIcon, SettingsIcon } from '../icons'
import { PatternAnimator } from '@gojuggle/animator-react'
import type { Layers, PropStyle, PropType } from '@gojuggle/animator-three'
import { animatorPalette, animatorPropColors, neutralColor } from '../colors'
import { useMantineBodyColor } from '../hooks/useMantineBodyColor'
import {
  ANIMATOR_DEFAULTS,
  ANIMATOR_RANGES,
  patternAnimatorHref,
  presetsFor,
  withPreset,
  type AnimatorSettings,
} from '../lib/animatorSettings'
import { vanillaSiteswapToJif } from '../lib/jif'
import { ExperimentalRibbon } from './ExperimentalRibbon'
import { PassistWidget } from './PassistWidget'
import classes from './AnimatorSlot.module.css'

// The embed shows the whole scene; layers and the camera are the full
// animator's to change.
const OURS_LAYERS: Layers = { props: true, hands: true, traces: true, body: true, floor: true }
const OURS_HEIGHT = 340

const PROP_OPTIONS: { label: string; value: PropType }[] = [
  { label: 'Balls', value: 'ball' },
  { label: 'Rings', value: 'ring' },
  { label: 'Clubs', value: 'club' },
]

const propStyle = (type: PropType): PropStyle => ({
  type,
  ringSpin: { axis: 'x', reverse: false },
  clubSpin: { axis: 'x', reverse: false },
  colors: animatorPropColors,
  overrides: {},
})

interface AnimatorSlotProps {
  /** Normalized siteswap notation to animate. */
  pattern: string
  /** Ball count (SiteswapInfo.props), used to build the passist JIF. */
  propCount: number
}

const feedbackUrl = (pattern: string) => {
  const url = new URL('https://github.com/gottschali/go-juggle/issues/new')
  url.searchParams.set('title', `Animator feedback: ${pattern}`)
  url.searchParams.set('body', 'What looks wrong:\n')
  return url.toString()
}

type Backend = 'passist' | 'jugglinglab' | 'ours'

const BACKEND_OPTIONS: { label: string; value: Backend }[] = [
  { label: 'passist', value: 'passist' },
  { label: 'Juggling Lab', value: 'jugglinglab' },
  { label: 'Ours', value: 'ours' },
]

/**
 * Our animator's settings, behind a gear beside the prop switch: the hand
 * movement, and the pace, dwell and playback speed the full animator's
 * toolbar has, so a tweak here carries over when the pattern is opened there.
 */
function OursSettings({
  pattern,
  settings,
  onChange,
}: {
  pattern: string
  settings: AnimatorSettings
  onChange: (next: AnimatorSettings) => void
}) {
  const presets = useMemo(() => presetsFor(pattern), [pattern])
  const set = (patch: Partial<AnimatorSettings>) => onChange({ ...settings, ...patch })
  return (
    <Popover position="bottom-end" withinPortal>
      <Tooltip label="Animation settings">
        <Popover.Target>
          <ActionIcon variant="default" size="md" aria-label="Animation settings">
            <SettingsIcon size={16} />
          </ActionIcon>
        </Popover.Target>
      </Tooltip>
      <Popover.Dropdown w={260}>
        <Stack gap="sm">
          <Select
            size="xs"
            label="Hand movement"
            value={settings.preset}
            data={presets}
            allowDeselect={false}
            comboboxProps={{ withinPortal: false }}
            onChange={(v) => v && onChange(withPreset(settings, v))}
          />
          <Stack gap={2}>
            <Text size="xs">Tempo: {settings.tempo.toFixed(1)} beats/s</Text>
            <Slider
              size="xs"
              {...ANIMATOR_RANGES.tempo}
              step={0.1}
              value={settings.tempo}
              onChange={(tempo) => set({ tempo })}
              label={null}
              thumbLabel="Tempo"
            />
          </Stack>
          <Stack gap={2}>
            <Text size="xs">Dwell: {settings.dwellPct.toFixed(0)}%</Text>
            <Slider
              size="xs"
              {...ANIMATOR_RANGES.dwellPct}
              step={1}
              value={settings.dwellPct}
              onChange={(dwellPct) => set({ dwellPct })}
              label={null}
              thumbLabel="Dwell"
            />
          </Stack>
          <Stack gap={2}>
            <Text size="xs">Playback speed: {settings.speed.toFixed(2)}x</Text>
            <Slider
              size="xs"
              {...ANIMATOR_RANGES.speed}
              step={0.05}
              value={settings.speed}
              onChange={(speed) => set({ speed })}
              label={null}
              thumbLabel="Playback speed"
            />
          </Stack>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}

/**
 * Embeds third-party animators next to our own <PatternAnimator>, the
 * third ("Ours") backend in this switcher during the transition -- all
 * stay visible for direct comparison feedback while it's still marked
 * experimental.
 *
 * passist ships a standalone widget module meant for exactly this kind of
 * embedding (passist.org/api/animation-widget-demo.html); a raw iframe to
 * its app pages would drag in their nav chrome. Juggling Lab has no such
 * widget, and its /anim endpoint (an interactive page, not an image, since
 * the Kotlin Multiplatform rewrite) hangs indefinitely when framed cross-origin
 * -- loads fine standalone, so it's not an X-Frame-Options/CSP block, more
 * likely its WASM bundle relies on IndexedDB caching that's unavailable to a
 * partitioned third-party iframe. Link out instead of shipping a dead spinner.
 *
 * Ours takes its settings in the embed (props up front, the rest behind a
 * gear) and links to the full Pattern Animator with them, as the state graph
 * beside it links to the graph app.
 */
export function AnimatorSlot({ pattern, propCount }: AnimatorSlotProps) {
  const [backend, setBackend] = useState<Backend>('passist')
  const [oursPlaying, setOursPlaying] = useState(true)
  const [oursError, setOursError] = useState<string | null>(null)
  const [settings, setSettings] = useState<AnimatorSettings>(ANIMATOR_DEFAULTS)
  const prop = useMemo(() => propStyle(settings.prop), [settings.prop])
  const colorScheme = useComputedColorScheme('dark')
  const bodyColor = useMantineBodyColor()
  const encoded = encodeURIComponent(pattern)
  const passistUrl = `https://www.passist.org/siteswap/${encoded}?jugglers=1`
  const jlUrl = `https://jugglinglab.org/anim?pattern=${encoded}`
  const jif = useMemo(() => vanillaSiteswapToJif(pattern, propCount), [pattern, propCount])
  // A preset written for another pattern does not fit this one: back to the
  // default rather than animate it badly.
  const preset = presetsFor(pattern).some((p) => p.value === settings.preset)
    ? settings.preset
    : ANIMATOR_DEFAULTS.preset

  return (
    <Stack gap="xs">
      <Group justify="space-between" align="center">
        <Title order={5}>Animate</Title>
        <Anchor href={feedbackUrl(pattern)} target="_blank" rel="noreferrer" size="xs" c="dimmed">
          Something look wrong? Let us know
        </Anchor>
      </Group>
      <Text size="xs" c="dimmed">
        Our own animator is in beta; the others are embedded from other juggling projects.
      </Text>

      <Group justify="space-between" align="center" gap="xs">
        <SegmentedControl
          size="xs"
          value={backend}
          onChange={(v) => setBackend(v as Backend)}
          data={BACKEND_OPTIONS}
        />
        {backend === 'ours' && !oursError ? (
          <Group gap="xs">
            <SegmentedControl
              size="xs"
              aria-label="Props"
              value={settings.prop}
              onChange={(v) => setSettings((s) => ({ ...s, prop: v as PropType }))}
              data={PROP_OPTIONS}
            />
            <OursSettings pattern={pattern} settings={settings} onChange={setSettings} />
          </Group>
        ) : null}
      </Group>

      {backend === 'passist' ? (
        <Stack gap={4}>
          {jif ? (
            <PassistWidget
              key={pattern}
              moduleUrl="https://passist.org/api/animation-widget-standalone.mjs"
              jif={jif}
            />
          ) : (
            <Text size="sm" c="dimmed">
              This pattern isn't in plain vanilla notation, so we can't build a passist animation
              for it here. Open it in passist directly instead.
            </Text>
          )}
          <Anchor href={passistUrl} target="_blank" rel="noreferrer" size="xs" c="dimmed">
            Open in passist
          </Anchor>
        </Stack>
      ) : null}

      {backend === 'jugglinglab' ? (
        <Stack gap={4} align="flex-start" className={classes.linkCard}>
          <Text size="sm">
            Juggling Lab doesn't embed reliably in-page (it hangs when loaded in an iframe here,
            though it works fine on their own site).
          </Text>
          <Anchor href={jlUrl} target="_blank" rel="noreferrer" size="sm">
            Open in Juggling Lab
          </Anchor>
        </Stack>
      ) : null}

      {backend === 'ours' ? (
        <ExperimentalRibbon label="Beta">
          <Box className={classes.stage} h={OURS_HEIGHT}>
            <PatternAnimator
              key={pattern}
              pattern={pattern}
              preset={preset}
              dwellPct={settings.dwellPct}
              tempo={settings.tempo}
              speed={settings.speed}
              playing={oursPlaying}
              layers={OURS_LAYERS}
              prop={prop}
              palette={animatorPalette}
              follow
              overlay={false}
              background={bodyColor}
              dark={colorScheme === 'dark'}
              onError={setOursError}
            />
            {oursError ? (
              <Text size="sm" c="dimmed" className={classes.message}>
                Our animator draws one juggler for now, so it can't show this pattern yet.
              </Text>
            ) : (
              <>
                <Tooltip label="Open in the Pattern Animator">
                  <ActionIcon
                    component={Link}
                    to={patternAnimatorHref(pattern, { ...settings, preset })}
                    color={neutralColor}
                    size="sm"
                    aria-label="Open in the Pattern Animator"
                    className={classes.open}
                  >
                    <AnimatorIcon size={14} />
                  </ActionIcon>
                </Tooltip>
                <Tooltip label={oursPlaying ? 'Pause' : 'Play'}>
                  <ActionIcon
                    size="lg"
                    variant="default"
                    aria-label={oursPlaying ? 'Pause' : 'Play'}
                    className={classes.play}
                    onClick={() => setOursPlaying((p) => !p)}
                  >
                    {oursPlaying ? <PauseIcon size={18} /> : <PlayIcon size={18} />}
                  </ActionIcon>
                </Tooltip>
              </>
            )}
          </Box>
        </ExperimentalRibbon>
      ) : null}
    </Stack>
  )
}
