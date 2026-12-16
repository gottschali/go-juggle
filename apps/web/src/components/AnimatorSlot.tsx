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
import type { Layers, PropStyle, PropType } from '@gojuggle/animator-three'
import { animatorPalette, animatorPropColors, neutralColor } from '../colors'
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
import { FeedbackModal } from './FeedbackForm'
import classes from './AnimatorSlot.module.css'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'

// The embed shows the whole scene; layers and the camera are the full
// animator's to change.
const LAYERS: Layers = { props: true, hands: true, traces: true, body: true, floor: true }
const STAGE_HEIGHT = 340

const PROP_OPTIONS: { label: string; value: PropType }[] = [
  {
    get label() {
      return i18next.t('shared.balls', 'Balls')
    },
    value: 'ball',
  },
  {
    get label() {
      return i18next.t('patternAnimator.rings', 'Rings')
    },
    value: 'ring',
  },
  {
    get label() {
      return i18next.t('patternAnimator.clubs', 'Clubs')
    },
    value: 'club',
  },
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
  /** Settings to start from instead of the embed's defaults, e.g. a post's clubs. */
  initial?: Partial<AnimatorSettings>
  /**
   * For a document: no "Animate" heading and no feedback link, only the
   * stage and its controls.
   */
  bare?: boolean
}

/** The embed starts slower than the full animator: beside a page's text, 0.75x is hectic. */
const SLOT_SPEED = 0.5

/**
 * Our animator's settings, behind a gear beside the prop switch: the hand
 * movement, and the pace, dwell and playback speed the full animator's
 * toolbar has, so a tweak here carries over when the pattern is opened there.
 */
function AnimatorSettingsMenu({
  pattern,
  settings,
  onChange,
}: {
  pattern: string
  settings: AnimatorSettings
  onChange: (next: AnimatorSettings) => void
}) {
  const { t } = useTranslation()
  const presets = useMemo(() => presetsFor(pattern), [pattern])
  const set = (patch: Partial<AnimatorSettings>) => onChange({ ...settings, ...patch })
  return (
    <Popover position="bottom-end" withinPortal>
      <Tooltip label={t('patternAnimator.animationSettings', 'Animation settings')}>
        <Popover.Target>
          <ActionIcon
            variant="default"
            size="md"
            aria-label={t('patternAnimator.animationSettings', 'Animation settings')}
          >
            <SettingsIcon size={16} />
          </ActionIcon>
        </Popover.Target>
      </Tooltip>
      <Popover.Dropdown w={260}>
        <Stack gap="sm">
          <Select
            size="xs"
            label={t('patternAnimator.handMovement', 'Hand movement')}
            value={settings.preset}
            data={presets}
            allowDeselect={false}
            comboboxProps={{ withinPortal: false }}
            onChange={(v) => v && onChange(withPreset(settings, v))}
          />
          <Stack gap={2}>
            <Text size="xs">
              {t('patternAnimator.tempoBeatss', 'Tempo: {{tempo}} beats/s', {
                tempo: settings.tempo.toFixed(1),
              })}
            </Text>
            <Slider
              size="xs"
              {...ANIMATOR_RANGES.tempo}
              step={0.1}
              value={settings.tempo}
              onChange={(tempo) => set({ tempo })}
              label={null}
              thumbLabel={t('patternAnimator.tempo', 'Tempo')}
            />
          </Stack>
          <Stack gap={2}>
            <Text size="xs">
              {t('patternAnimator.dwellPct', 'Dwell: {{dwellPct}}%', {
                dwellPct: settings.dwellPct.toFixed(0),
              })}
            </Text>
            <Slider
              size="xs"
              {...ANIMATOR_RANGES.dwellPct}
              step={1}
              value={settings.dwellPct}
              onChange={(dwellPct) => set({ dwellPct })}
              label={null}
              thumbLabel={t('shared.dwell', 'Dwell')}
            />
          </Stack>
          <Stack gap={2}>
            <Text size="xs">
              {t('patternAnimator.playbackSpeedX', 'Playback speed: {{speed}}x', {
                speed: settings.speed.toFixed(2),
              })}
            </Text>
            <Slider
              size="xs"
              {...ANIMATOR_RANGES.speed}
              step={0.05}
              value={settings.speed}
              onChange={(speed) => set({ speed })}
              label={null}
              thumbLabel={t('shared.playbackSpeed', 'Playback speed')}
            />
          </Stack>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}

/**
 * The info page's animation of a pattern, also a blog post's ```animator
 * fence (MarkdownEmbed): our animator (in beta), with its
 * settings in the embed (props up front, the rest behind a gear) and a link
 * to the full Pattern Animator with them, as the state graph beside it links
 * to the graph app. Other sites' animators are in the page's "Open in" menu
 * (OpenPatternIn).
 */
export function AnimatorSlot({ pattern, initial, bare = false }: AnimatorSlotProps) {
  const { t } = useTranslation()
  const [playing, setPlaying] = useState(true)
  const [metronome, setMetronome] = useState(false)
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [settings, setSettings] = useState<AnimatorSettings>({
    ...ANIMATOR_DEFAULTS,
    speed: SLOT_SPEED,
    ...initial,
  })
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
        {bare ? <span /> : <Title order={5}>{t('shared.animate', 'Animate')}</Title>}
        {error ? null : (
          <Group gap="xs">
            <SegmentedControl
              size="xs"
              aria-label={t('shared.props', 'Props')}
              value={settings.prop}
              onChange={(v) => setSettings((s) => ({ ...s, prop: v as PropType }))}
              data={PROP_OPTIONS}
            />
            <AnimatorSettingsMenu pattern={pattern} settings={settings} onChange={setSettings} />
          </Group>
        )}
      </Group>

      <ExperimentalRibbon>
        <Box className={classes.stage} h={STAGE_HEIGHT}>
          <PatternAnimator
            key={pattern}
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
              {t(
                'patternAnimator.theAnimatorCantDrawThisPatternYetTryItIn',
                "The animator can't draw this pattern yet. Try it in another animator from the Open in menu above.",
              )}
            </Text>
          ) : (
            <>
              <Tooltip
                label={t(
                  'patternAnimator.openInThePatternAnimator',
                  'Open in the Pattern Animator',
                )}
              >
                <ActionIcon
                  component={Link}
                  to={patternAnimatorHref(pattern, { ...settings, preset })}
                  color={neutralColor}
                  size="sm"
                  aria-label={t(
                    'patternAnimator.openInThePatternAnimator',
                    'Open in the Pattern Animator',
                  )}
                  className={classes.open}
                >
                  <AnimatorIcon size={14} />
                </ActionIcon>
              </Tooltip>
              <Tooltip
                label={
                  metronome
                    ? t('patternAnimator.metronomeOff', 'Metronome off')
                    : t('patternAnimator.metronomeOn', 'Metronome on')
                }
              >
                <ActionIcon
                  size="lg"
                  variant={metronome ? 'filled' : 'default'}
                  aria-label={t('shared.metronome', 'Metronome')}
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
              <Tooltip label={playing ? t('shared.pause', 'Pause') : t('shared.play', 'Play')}>
                <ActionIcon
                  size="lg"
                  variant="default"
                  aria-label={playing ? t('shared.pause', 'Pause') : t('shared.play', 'Play')}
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
      {bare ? null : (
        <>
          <Anchor
            component="button"
            type="button"
            size="xs"
            c="dimmed"
            style={{ alignSelf: 'flex-start' }}
            onClick={() => setFeedbackOpen(true)}
          >
            {t('patternAnimator.somethingLookWrongLetUsKnow', 'Something look wrong? Let us know')}
          </Anchor>
          <FeedbackModal opened={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
        </>
      )}
    </Stack>
  )
}
