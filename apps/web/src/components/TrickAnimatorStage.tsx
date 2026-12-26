import { ActionIcon, Box, useComputedColorScheme } from '@mantine/core'
import { PatternAnimator } from '@gojuggle/animator-react'
import type { CameraFrame, Layers } from '@gojuggle/animator-three'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Trick } from '../api/types'
import { useMotionGate } from '../hooks/useMotionGate'
import { PauseIcon, PlayIcon } from '../icons'
import { animatorPalette, animatorPropColors } from '../colors'
import { AVATAR_URL, fromTrickAnimation, throwStylesOf } from '../lib/animatorSettings'

/** Whether a computed color lets what is behind it show through: no color, or alpha 0. */
const isClear = (color: string) => !color || color === 'transparent' || /,\s*0\)$/.test(color)

/** The color an element is drawn on: its own background, else the nearest one behind it. */
function backdropOf(el: Element | null): string | undefined {
  for (; el; el = el.parentElement) {
    const color = getComputedStyle(el).backgroundColor
    if (!isClear(color)) return color
  }
  return undefined
}

// The juggler and the props, without the traces' clutter on a card.
const LAYERS: Layers = { props: true, hands: true, traces: false, body: true }

// The juggler head to feet, not only the pattern.
const FRAME: CameraFrame = { body: true }

/**
 * A trick juggled by the 3D animator as the trick's own animation says (its
 * movement, throws and rules), with no controls: for a card that shows one
 * trick at a time. The stage takes no pointer input, so a drag on it moves
 * the card rather than the camera. It fills its box, the juggler framed
 * head to feet. Draws nothing when the animator cannot.
 */
export default function TrickAnimatorStage({ trick, pattern }: { trick: Trick; pattern: string }) {
  const settings = useMemo(() => fromTrickAnimation(trick.animation, trick.prop), [trick])
  const prop = useMemo(
    () => ({
      type: settings.prop,
      spins: settings.spin ? { [settings.prop]: settings.spin } : undefined,
      colors: animatorPropColors,
      overrides: {},
    }),
    [settings.prop, settings.spin],
  )
  const styles = useMemo(() => throwStylesOf(settings), [settings])
  const { t } = useTranslation()
  const { reduced, playing, toggle } = useMotionGate()
  const colorScheme = useComputedColorScheme('dark')
  // The scene paints its own background (three.js), the card's color under it.
  const ref = useRef<HTMLDivElement>(null)
  const [background, setBackground] = useState<string>()
  useLayoutEffect(() => setBackground(backdropOf(ref.current)), [colorScheme])
  const [error, setError] = useState<string | null>(null)
  if (error) return null
  return (
    <Box
      ref={ref}
      h="100%"
      pos="relative"
      style={{ pointerEvents: 'none' }}
      aria-hidden={reduced ? undefined : true}
    >
      <PatternAnimator
        key={pattern}
        figureUrl={AVATAR_URL}
        frame={FRAME}
        pattern={pattern}
        preset={settings.preset}
        choreo={settings.choreo ?? undefined}
        modifiers={settings.modifiers}
        rules={settings.rules}
        styles={styles}
        dwellPct={settings.dwellPct}
        tempo={settings.tempo}
        speed={settings.speed}
        playing={playing}
        layers={LAYERS}
        prop={prop}
        palette={animatorPalette}
        overlay={false}
        background={background}
        dark={colorScheme === 'dark'}
        onError={setError}
      />
      {reduced ? (
        <ActionIcon
          size="lg"
          variant="default"
          pos="absolute"
          bottom={8}
          right={8}
          style={{ pointerEvents: 'auto' }}
          aria-label={playing ? t('common.pause') : t('common.play')}
          onClick={toggle}
        >
          {playing ? <PauseIcon size={18} /> : <PlayIcon size={18} />}
        </ActionIcon>
      ) : null}
    </Box>
  )
}
