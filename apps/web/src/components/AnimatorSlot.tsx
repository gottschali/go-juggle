import {
  ActionIcon,
  Anchor,
  Box,
  Center,
  Group,
  Popover,
  SegmentedControl,
  Select,
  Stack,
  Text,
  Title,
  Tooltip,
  useComputedColorScheme,
  VisuallyHidden,
} from '@mantine/core'
import { useIntersection } from '@mantine/hooks'
import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AnimatorIcon, MetronomeIcon, PauseIcon, PlayIcon, SettingsIcon } from '../icons'
import { propIcons } from '../iconSets'
import { propLabels, type PropKind } from '../lib/props'
import { PatternAnimator } from '@gojuggle/animator-react'
import type { Layers, PropStyle, PropType, Spin } from '@gojuggle/animator-three'
import { animatorPalette, animatorPropColors, neutralColor } from '../colors'
import { useMantineBodyColor } from '../hooks/useMantineBodyColor'
import { resumeAudio } from '../lib/beatAudio'
import { handTick } from '../lib/siteswapGame/metronome'
import {
  ANIMATOR_DEFAULTS,
  AVATAR_URL,
  patternAnimatorHref,
  presetsFor,
  throwStylesOf,
  withPreset,
  type AnimatorSettings,
} from '../lib/animatorSettings'
import { DwellSlider, SpeedSlider, TempoSlider } from './AnimatorSliders'
import { ExperimentalRibbon } from './ExperimentalRibbon'
import { FeedbackModal } from './FeedbackModal'
import classes from './AnimatorSlot.module.css'
import { useTranslation } from 'react-i18next'
import { useMotionGate } from '../hooks/useMotionGate'
import { noun } from '../lib/noun'

// The juggler and the props, without the orbits' lines, as the full animator
// starts; layers and the camera are its to change.
const LAYERS: Layers = { props: true, hands: true, traces: false, body: true }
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

const propStyle = (type: PropType, spin: Spin | null, orbitOrder?: number[]): PropStyle => ({
  type,
  spins: spin ? { [type]: spin } : undefined,
  colors:
    orbitOrder?.map((orbit) => animatorPropColors[orbit % animatorPropColors.length]) ??
    animatorPropColors,
  overrides: {},
})

interface AnimatorSlotProps {
  /** Normalized siteswap notation to animate. */
  pattern: string
  /** Settings to start from instead of the embed's defaults, e.g. a post's clubs, or a trick's animation. */
  initial?: Partial<AnimatorSettings>
  /** The id of the trick animated, for the full animator to save back to. */
  trick?: string
  /** The section's title, where the page's own differ from the info page's. */
  title?: ReactNode
  /**
   * For a document: no "Animate" heading and no feedback link, only the
   * stage and its controls.
   */
  bare?: boolean
  /**
   * Plays the pattern from the props in the hands once the stage is in view;
   * another number plays it again.
   */
  start?: number
  /** See PatternPreview. */
  entry?: boolean
  orbitOrder?: number[]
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
      <Tooltip label={t('animator.slot.animationSettings')}>
        <Popover.Target>
          <ActionIcon variant="default" size="md" aria-label={t('animator.slot.animationSettings')}>
            <SettingsIcon size={16} />
          </ActionIcon>
        </Popover.Target>
      </Tooltip>
      <Popover.Dropdown w={260}>
        <Stack gap="sm">
          <Select
            size="xs"
            label={t('animator.slot.handMovement')}
            // a movement of the trick's own is played in place of a preset's
            value={settings.choreo ? null : settings.preset}
            placeholder={t('animator.slot.ownMovement')}
            data={presets}
            allowDeselect={false}
            comboboxProps={{ withinPortal: false }}
            onChange={(v) => v && onChange({ ...withPreset(settings, v), choreo: null })}
          />
          <Stack gap={2}>
            <Text size="xs">
              {t('animator.tempoBeatsS', {
                tempo: settings.tempo.toFixed(1),
              })}
            </Text>
            <TempoSlider
              value={settings.tempo}
              onChange={(tempo) => set({ tempo })}
              thumbLabel={t('animator.slot.tempo')}
            />
          </Stack>
          <Stack gap={2}>
            <Text size="xs">
              {t('animator.dwellDwellPct', {
                dwellPct: settings.dwellPct.toFixed(0),
              })}
            </Text>
            <DwellSlider
              value={settings.dwellPct}
              onChange={(dwellPct) => set({ dwellPct })}
              thumbLabel={t('common.dwell')}
            />
          </Stack>
          <Stack gap={2}>
            <Text size="xs">
              {t('animator.slot.playbackSpeedX', {
                speed: settings.speed.toFixed(2),
              })}
            </Text>
            <SpeedSlider
              value={settings.speed}
              onChange={(speed) => set({ speed })}
              thumbLabel={t('common.playbackSpeed')}
            />
          </Stack>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}

/**
 * The info page's animation of a pattern, also a trick page's (as the trick
 * is thrown, `initial`) and a blog post's ```animator fence (MarkdownEmbed): our animator (in beta), with its
 * settings in the embed (props up front, the rest behind a gear) and a link
 * to the full Pattern Animator with them, as the state graph beside it links
 * to the graph app. Other sites' animators are in the page's "Open in" menu
 * (OpenPatternIn).
 */
export function AnimatorSlot({
  pattern,
  initial,
  trick,
  title,
  bare = false,
  start,
  entry: withEntry = false,
  orbitOrder,
}: AnimatorSlotProps) {
  const { t } = useTranslation()
  // With reduced motion it waits for the play button.
  const { reduced } = useMotionGate()
  const [playing, setPlaying] = useState(!reduced)
  // A start asked for plays, or with reduced motion waits in the hands.
  const [seenStart, setSeenStart] = useState(start)
  if (start !== seenStart) {
    setSeenStart(start)
    if (start !== undefined && !reduced) setPlaying(true)
  }
  const { ref: stageRef, entry } = useIntersection<HTMLDivElement>({ threshold: 0.6 })
  const [resting, setResting] = useState(false)
  const [metronome, setMetronome] = useState(false)
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [settings, setSettings] = useState<AnimatorSettings>({
    ...ANIMATOR_DEFAULTS,
    speed: SLOT_SPEED,
    ...initial,
  })
  const prop = useMemo(
    () => propStyle(settings.prop, settings.spin, orbitOrder),
    [settings.prop, settings.spin, orbitOrder],
  )
  const styles = useMemo(() => throwStylesOf(settings), [settings])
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
        {bare ? <span /> : (title ?? <Title order={5}>{t('common.animate')}</Title>)}
        {error ? null : (
          <Group gap="xs">
            <SegmentedControl
              size="xs"
              aria-label={noun('prop', 2, 'title')}
              value={settings.prop}
              onChange={(v) =>
                setSettings((s) => ({
                  ...s,
                  prop: v as PropType,
                  // the spin is that of the prop it came with
                  spin: v === initial?.prop ? (initial.spin ?? null) : null,
                }))
              }
              data={PROP_OPTIONS}
            />
            <AnimatorSettingsMenu pattern={pattern} settings={settings} onChange={setSettings} />
          </Group>
        )}
      </Group>

      <ExperimentalRibbon>
        <Box ref={stageRef} className={classes.stage} h={STAGE_HEIGHT}>
          <PatternAnimator
            key={pattern}
            figureUrl={AVATAR_URL}
            pattern={pattern}
            preset={preset}
            choreo={settings.choreo ?? undefined}
            modifiers={settings.modifiers}
            rules={settings.rules}
            styles={styles}
            dwellPct={settings.dwellPct}
            tempo={settings.tempo}
            speed={settings.speed}
            playing={playing}
            start={entry?.isIntersecting ? start : undefined}
            entry={withEntry}
            onStartRest={setResting}
            layers={LAYERS}
            prop={prop}
            palette={animatorPalette}
            overlay={false}
            background={bodyColor}
            dark={colorScheme === 'dark'}
            onError={setError}
            onThrows={metronome ? handTick : undefined}
          />
          {resting ? (
            <Text className={classes.go} aria-hidden>
              {t('animator.go')}
            </Text>
          ) : null}
          {error ? (
            <Text size="sm" c="dimmed" className={classes.message}>
              {t('animator.slot.cantDraw')}
            </Text>
          ) : (
            <>
              <Tooltip label={t('animator.slot.openPatternAnimator')}>
                <ActionIcon
                  component={Link}
                  to={patternAnimatorHref(pattern, { ...settings, preset }, trick)}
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
