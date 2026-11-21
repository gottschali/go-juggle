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
import { AnimatorIcon, MetronomeIcon, PauseIcon, PlayIcon, SettingsIcon } from '../icons'
import { PatternAnimator } from '@gojuggle/animator-react'
import type { FigureStyle, Layers, PropStyle, PropType } from '@gojuggle/animator-three'
import { animatorPalette, animatorPropColors, neutralColor } from '../colors'
import { AVATAR_URL, FIGURE_OPTIONS, useFigureStyle } from '../hooks/useFigureStyle'
import { useMantineBodyColor } from '../hooks/useMantineBodyColor'
import { resumeAudio } from '../lib/beatAudio'
import { handTick } from '../lib/siteswapGame/metronome'
import {
  ANIMATOR_DEFAULTS,
  ANIMATOR_RANGES,
  patternAnimatorHref,
  presetsFor,
  withPreset,
  type AnimatorSettings,
} from '../lib/animatorSettings'
import { ExperimentalRibbon } from './ExperimentalRibbon'
import classes from './AnimatorSlot.module.css'

// The embed shows the whole scene; layers and the camera are the full
// animator's to change.
const LAYERS: Layers = { props: true, hands: true, traces: true, body: true, floor: true }
const STAGE_HEIGHT = 340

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
}

const feedbackUrl = (pattern: string) => {
  const url = new URL('https://github.com/gottschali/go-juggle/issues/new')
  url.searchParams.set('title', `Animator feedback: ${pattern}`)
  url.searchParams.set('body', 'What looks wrong:\n')
  return url.toString()
}

/**
 * Our animator's settings, behind a gear beside the prop switch: the hand
 * movement, and the pace, dwell and playback speed the full animator's
 * toolbar has, so a tweak here carries over when the pattern is opened there.
 */
function AnimatorSettingsMenu({
  pattern,
  settings,
  onChange,
  figure,
  onFigureChange,
}: {
  pattern: string
  settings: AnimatorSettings
  onChange: (next: AnimatorSettings) => void
  figure: FigureStyle
  onFigureChange: (next: FigureStyle) => void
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
          <Stack gap={2}>
            <Text size="xs">Juggler</Text>
            <SegmentedControl
              size="xs"
              fullWidth
              value={figure}
              onChange={(v) => onFigureChange(v as FigureStyle)}
              data={FIGURE_OPTIONS}
              aria-label="Juggler figure"
            />
          </Stack>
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
 * The info page's animation of a pattern: our animator (in beta), with its
 * settings in the embed (props up front, the rest behind a gear) and a link
 * to the full Pattern Animator with them, as the state graph beside it links
 * to the graph app. Other sites' animators are in the page's "Open in" menu
 * (OpenPatternIn).
 */
export function AnimatorSlot({ pattern }: AnimatorSlotProps) {
  const [playing, setPlaying] = useState(true)
  const [metronome, setMetronome] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [settings, setSettings] = useState<AnimatorSettings>(ANIMATOR_DEFAULTS)
  const [figure, setFigure] = useFigureStyle()
  const prop = useMemo(() => propStyle(settings.prop), [settings.prop])
  const colorScheme = useComputedColorScheme('dark')
  const bodyColor = useMantineBodyColor()
  // A preset written for another pattern does not fit this one: back to the
  // default rather than animate it badly.
  const preset = presetsFor(pattern).some((p) => p.value === settings.preset)
    ? settings.preset
    : ANIMATOR_DEFAULTS.preset

  return (
    <Stack gap="xs">
      <Group justify="space-between" align="center" gap="xs">
        <Title order={5}>Animate</Title>
        {error ? null : (
          <Group gap="xs">
            <SegmentedControl
              size="xs"
              aria-label="Props"
              value={settings.prop}
              onChange={(v) => setSettings((s) => ({ ...s, prop: v as PropType }))}
              data={PROP_OPTIONS}
            />
            <AnimatorSettingsMenu
              pattern={pattern}
              settings={settings}
              onChange={setSettings}
              figure={figure}
              onFigureChange={setFigure}
            />
          </Group>
        )}
      </Group>

      <ExperimentalRibbon label="Beta">
        <Box className={classes.stage} h={STAGE_HEIGHT}>
          <PatternAnimator
            key={pattern}
            figure={figure}
            figureUrl={AVATAR_URL}
            pattern={pattern}
            preset={preset}
            dwellPct={settings.dwellPct}
            tempo={settings.tempo}
            speed={settings.speed}
            playing={playing}
            layers={LAYERS}
            prop={prop}
            palette={animatorPalette}
            follow
            overlay={false}
            background={bodyColor}
            dark={colorScheme === 'dark'}
            onError={setError}
            onThrows={metronome ? handTick : undefined}
          />
          {error ? (
            <Text size="sm" c="dimmed" className={classes.message}>
              The animator can't draw this pattern yet. Try it in another animator from the Open in
              menu above.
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
              <Tooltip label={metronome ? 'Metronome off' : 'Metronome on'}>
                <ActionIcon
                  size="lg"
                  variant={metronome ? 'filled' : 'default'}
                  aria-label="Metronome"
                  aria-pressed={metronome}
                  className={classes.metronome}
                  onClick={() => {
                    resumeAudio()
                    setMetronome((m) => !m)
                  }}
                >
                  <MetronomeIcon size={18} />
                </ActionIcon>
              </Tooltip>
              <Tooltip label={playing ? 'Pause' : 'Play'}>
                <ActionIcon
                  size="lg"
                  variant="default"
                  aria-label={playing ? 'Pause' : 'Play'}
                  className={classes.play}
                  onClick={() => setPlaying((p) => !p)}
                >
                  {playing ? <PauseIcon size={18} /> : <PlayIcon size={18} />}
                </ActionIcon>
              </Tooltip>
            </>
          )}
        </Box>
      </ExperimentalRibbon>
      <Anchor href={feedbackUrl(pattern)} target="_blank" rel="noreferrer" size="xs" c="dimmed">
        Something look wrong? Let us know
      </Anchor>
    </Stack>
  )
}
