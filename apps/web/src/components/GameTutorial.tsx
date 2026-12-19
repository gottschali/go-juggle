import { Center, Text } from '@mantine/core'
import { useTranslation } from 'react-i18next'
import { accentColor, neutralColor, themeVar } from '../colors'
import { HAND_LINE, heightToY } from '../lib/siteswapGame/swipe'
import { throwToChar } from '../lib/siteswapNotation'
import { DEMO_MAX_HEIGHT } from '../lib/siteswapGame/lessons'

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
export function HoleCue() {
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
