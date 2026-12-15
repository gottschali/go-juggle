import {
  ActionIcon,
  Anchor,
  Box,
  Center,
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
  VisuallyHidden,
} from '@mantine/core'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatorIcon, MetronomeIcon, PauseIcon, PlayIcon, propIcons, SettingsIcon } from '../icons'
import { propLabels, type PropKind } from '../lib/props'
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
import { FeedbackModal } from './FeedbackForm'
import classes from './AnimatorSlot.module.css'
import { useTranslation } from 'react-i18next'
import { noun } from '../lib/noun'

// The embed shows the whole scene; layers and the camera are the full
// animator's to change.
const LAYERS: Layers = { props: true, hands: true, traces: true, body: true, floor: true }
const STAGE_HEIGHT = 340

/** The props the animator draws, as the log form's prop picker shows them. */
const PROP_KINDS: { value: PropType; kind: PropKind }[] = [
  { value: 'ball', kind: 'balls' },
  { value: 'ring', kind: 'rings' },
  { value: 'club', kind: 'clubs' },
]

const PROP_OPTIONS = PROP_KINDS.map(({ value, kind }) => {
  const Icon = propIcons[kind]
  return {
    value,
    label: (
      <Tooltip label={propLabels[kind]}>
        <Center>
          <Icon size={16} aria-hidden />
          <VisuallyHidden>{propLabels[kind]}</VisuallyHidden>
        </Center>
      </Tooltip>
    ),
  }
})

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
  figure,
  onFigureChange,
}: {
  pattern: string
  settings: AnimatorSettings
  onChange: (next: AnimatorSettings) => void
  figure: FigureStyle
  onFigureChange: (next: FigureStyle) => void
}) {
  const { t } = useTranslation()
  const presets = useMemo(() => presetsFor(pattern), [pattern])
  const set = (patch: Partial<AnimatorSettings>) => onChange({ ...settings, ...patch })
  return (
    <Popover position="bottom-end" withinPortal>
      <Tooltip label={t('animator.slot.animationSettings')}>
        <Popover.Target>
          <ActionIcon variant="default" size="md" aria-label={t('animator.slot.animationSettings')}>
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
            label={t('animator.slot.handMovement')}
            value={settings.preset}
            data={presets}
            allowDeselect={false}
            comboboxProps={{ withinPortal: false }}
            onChange={(v) => v && onChange(withPreset(settings, v))}
          />
          <Stack gap={2}>
            <Text size="xs">
              {t('animator.tempoBeatsS', {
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
              thumbLabel={t('animator.slot.tempo')}
            />
          </Stack>
          <Stack gap={2}>
            <Text size="xs">
              {t('animator.dwellDwellPct', {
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
              thumbLabel={t('common.dwell')}
            />
          </Stack>
          <Stack gap={2}>
            <Text size="xs">
              {t('animator.slot.playbackSpeedX', {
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
              thumbLabel={t('common.playbackSpeed')}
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
        {bare ? <span /> : <Title order={5}>{t('common.animate')}</Title>}
        {error ? null : (
          <Group gap="xs">
            <SegmentedControl
              size="xs"
              aria-label={noun('prop', 2, 'title')}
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

      <ExperimentalRibbon>
        <Box className={classes.stage} h={STAGE_HEIGHT}>
          <PatternAnimator
            key={pattern}
            figure={figure}
            figureUrl={AVATAR_URL}
            pattern={pattern}
            preset={preset}
            modifiers={settings.modifiers}
            dwellPct={settings.dwellPct}
            tempo={settings.tempo}
            speed={settings.speed}
            playing={playing}
            layers={LAYERS}
            prop={prop}
            palette={animatorPalette}
            overlay={false}
            background={bodyColor}
            dark={colorScheme === 'dark'}
            onError={setError}
            onThrows={metronome ? handTick : undefined}
          />
          {error ? (
            <Text size="sm" c="dimmed" className={classes.message}>
              {t('animator.slot.cantDraw')}
            </Text>
          ) : (
            <>
              <Tooltip label={t('animator.slot.openPatternAnimator')}>
                <ActionIcon
                  component={Link}
                  to={patternAnimatorHref(pattern, { ...settings, preset })}
                  color={neutralColor}
                  size="sm"
                  aria-label={t('animator.slot.openPatternAnimator')}
                  className={classes.open}
                >
                  <AnimatorIcon size={14} />
                </ActionIcon>
              </Tooltip>
              <Tooltip label={metronome ? t('animator.metronomeOff') : t('animator.metronome')}>
                <ActionIcon
                  size="lg"
                  variant={metronome ? 'filled' : 'default'}
                  aria-label={t('common.metronome')}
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
              <Tooltip label={playing ? t('common.pause') : t('common.play')}>
                <ActionIcon
                  size="lg"
                  variant="default"
                  aria-label={playing ? t('common.pause') : t('common.play')}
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
            {t('animator.slot.somethingLookWrong')}
          </Anchor>
          <FeedbackModal opened={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
        </>
      )}
    </Stack>
  )
}
