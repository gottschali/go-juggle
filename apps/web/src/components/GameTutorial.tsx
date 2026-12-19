import { Alert, Anchor, Box, Button, Center, Group, Stack, Text } from '@mantine/core'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { accentColor, dangerColor, neutralColor, themeVar } from '../colors'
import { throwHeight } from '../lib/siteswapGame/engine'
import {
  HAND_LINE,
  hasTouch,
  heightToY,
  startsOnWrongSide,
  swipeHeight,
} from '../lib/siteswapGame/swipe'
import { throwToChar } from '../lib/siteswapNotation'
import { DEMO_MAX_HEIGHT } from '../lib/siteswapGame/lessons'
import { SwipeScale, SwipeZones } from './GameSwipeOverlays'

/** The throws asked for in the first try: a high one across, one on the other hand, a low one. */
const TARGETS = [5, 4, 1]
const MAX_HEIGHT = 5

/**
 * The first throws, with no clock: the throw due is shown large on a stage
 * with the swipe scale on it, and only the right throw goes on to the next.
 */
export function GameTutorialTry({ onDone, onSkip }: { onDone: () => void; onSkip: () => void }) {
  const { t } = useTranslation()
  const [touch] = useState(hasTouch)
  const [index, setIndex] = useState(0)
  const [wrong, setWrong] = useState<string>()
  const stage = useRef<HTMLDivElement>(null)
  const from = useRef<{ x: number; y: number } | null>(null)
  // After the throws comes the one thing to learn that is not a throw: a 0.
  const hole = index === TARGETS.length
  const target = TARGETS[index]
  const hand = (index % 2) as 0 | 1

  const answer = (height: number) => {
    if (hole) return
    if (height !== target) {
      setWrong(t('game.tutorial.wrongThrow', { got: throwToChar(height), target }))
      return
    }
    setWrong(undefined)
    setIndex(index + 1)
  }
  const answerRef = useRef(answer)
  useEffect(() => {
    answerRef.current = answer
  })
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select')) {
        return
      }
      const height = event.key.length === 1 ? throwHeight(event.key) : null
      if (height === null || height < 1 || height > MAX_HEIGHT) return
      event.preventDefault()
      answerRef.current(height)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    e.currentTarget.setPointerCapture(e.pointerId)
    from.current = { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const start = from.current
    from.current = null
    if (!start || hole) return
    const rect = e.currentTarget.getBoundingClientRect()
    const end = { x: e.clientX - rect.left, y: e.clientY - rect.top }
    const geometry = { start, end, width: rect.width, height: rect.height, hand }
    if (startsOnWrongSide({ ...geometry, maxHeight: MAX_HEIGHT })) {
      setWrong(t('game.tutorial.wrongSide'))
      return
    }
    const height = swipeHeight({ ...geometry, maxHeight: MAX_HEIGHT, due: target })
    if (height === null) setWrong(t('game.tutorial.swipeUp'))
    else answer(height)
  }

  return (
    <Stack>
      <Alert
        color={accentColor}
        title={
          hole ? t('game.tutorial.holeTitle') : t('game.tutorial.tryTitle', { done: index + 1 })
        }
      >
        {hole
          ? t('game.tutorial.hole')
          : `${touch ? t('game.tutorial.throwSwipe', { target }) : t('game.tutorial.throwKey', { target })} ${t('game.tutorial.noClock')}`}{' '}
        <Anchor component="button" type="button" size="sm" onClick={onSkip}>
          {t('game.tutorial.skip')}
        </Anchor>
      </Alert>
      <Box
        ref={stage}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (from.current = null)}
        style={{
          position: 'relative',
          height: 300,
          touchAction: 'none',
          border: `1px solid ${themeVar(neutralColor)}`,
          borderRadius: 'var(--mantine-radius-md)',
        }}
      >
        {touch && !hole && (
          <>
            <SwipeScale maxHeight={MAX_HEIGHT} />
            <SwipeZones activeHand={hand} />
          </>
        )}
        <Center
          aria-hidden
          style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
          fz={96}
          fw={800}
          c={themeVar(accentColor)}
          opacity={0.35}
        >
          {hole ? '0' : throwToChar(target)}
        </Center>
      </Box>
      {wrong && (
        <Text c={dangerColor} ta="center" role="alert">
          {wrong}
        </Text>
      )}
      {hole ? (
        <Group justify="center">
          <Button onClick={onDone}>{t('game.tutorial.continue')}</Button>
        </Group>
      ) : (
        <Group justify="center" gap="xs">
          {Array.from({ length: MAX_HEIGHT }, (_, i) => i + 1).map((h) => (
            <Button
              key={h}
              variant="default"
              size="compact-lg"
              tabIndex={-1}
              onClick={() => answer(h)}
            >
              {throwToChar(h)}
            </Button>
          ))}
        </Group>
      )}
    </Stack>
  )
}

/**
 * Drawn over the demo's stage: what the player would do for the throw that
 * comes next. A finger swiping up from the throwing hand's side on a touch
 * screen, arriving on the beat; the key lighting up on a keyboard.
 */
export function DemoCue({
  beat,
  stateBeat,
  touch,
  due,
}: {
  beat: number
  stateBeat: number
  touch: boolean
  /** The throw asked for next; for a 0 there is nothing to do. */
  due: number | undefined
}) {
  const color = themeVar(accentColor)
  // How far the beat has come to the next throw: 0 just after one, 1 on the next.
  const progress = Math.min(Math.max(beat - (stateBeat - 1), 0), 1)
  if (due === undefined) return null
  if (due === 0) return <HoleCue />
  if (!touch) {
    const pressed = due > 0 && progress > 0.85
    return (
      <Center
        aria-hidden
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none', alignItems: 'flex-end' }}
        pb="md"
      >
        <Center
          w={72}
          h={72}
          fz={36}
          fw={800}
          style={{
            border: `3px solid ${color}`,
            borderRadius: 12,
            color: pressed ? 'var(--mantine-color-white)' : color,
            background: pressed ? color : 'var(--mantine-color-body)',
            transform: pressed ? 'translateY(4px)' : undefined,
          }}
        >
          {throwToChar(due)}
        </Center>
      </Center>
    )
  }
  const hand = stateBeat % 2
  const startX = hand === 0 ? 75 : 25
  // An odd throw crosses to the other side.
  const endX = due % 2 === 1 ? 100 - startX : startX
  const startY = HAND_LINE * 100
  const endY = heightToY(due, DEMO_MAX_HEIGHT) * 100
  // The swipe takes the last part of the beat and reaches its end on the throw.
  const along = Math.min(Math.max((progress - 0.3) / 0.7, 0), 1)
  return (
    <svg
      aria-hidden
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
      }}
    >
      <line
        x1={`${startX}%`}
        y1={`${startY}%`}
        x2={`${endX}%`}
        y2={`${endY}%`}
        stroke={color}
        strokeWidth={4}
        strokeLinecap="round"
        strokeDasharray="8 6"
        opacity={0.6}
      />
      <circle
        cx={`${startX + (endX - startX) * along}%`}
        cy={`${startY + (endY - startY) * along}%`}
        r={16}
        fill={color}
        opacity={along > 0 ? 0.8 : 0}
      />
    </svg>
  )
}

/** What a 0 asks for: nothing. There is no ball to throw, a hole in the pattern. */
function HoleCue() {
  const { t } = useTranslation()
  return (
    <Center
      aria-hidden
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none', alignItems: 'flex-end' }}
      pb="md"
    >
      <Text
        fw={700}
        px="md"
        py="xs"
        style={{
          border: `3px dashed ${themeVar(neutralColor)}`,
          borderRadius: 12,
          background: 'var(--mantine-color-body)',
        }}
      >
        0: {t('game.tutorial.holeCue')}
      </Text>
    </Center>
  )
}
