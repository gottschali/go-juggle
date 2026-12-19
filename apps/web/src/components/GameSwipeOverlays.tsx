import { Group, Stack, Text } from '@mantine/core'
import { useTranslation } from 'react-i18next'
import { accentColor, neutralColor, themeVar } from '../colors'
import { SwipeUpIcon } from '../icons'
import { throwToChar } from '../lib/siteswapNotation'
import { heightToY } from '../lib/siteswapGame/swipe'

/**
 * Faint grey lines across the stage at the heights a swipe is read as: a swipe
 * ending between two lines is the throw numbered in the band.
 */
export function SwipeScale({ maxHeight }: { maxHeight: number }) {
  const color = themeVar(neutralColor)
  const at = (h: number) => `${heightToY(h, maxHeight) * 100}%`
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
      {Array.from({ length: maxHeight }, (_, i) => i + 1).map((h) => (
        <g key={h}>
          <line
            x1="0"
            x2="100%"
            y1={at(h + 0.5)}
            y2={at(h + 0.5)}
            stroke={color}
            strokeWidth={1}
            strokeDasharray="4 4"
            opacity={0.5}
          />
          <text x={6} y={at(h)} dy="0.35em" fontSize={11} fill={color} opacity={0.8}>
            {throwToChar(h)}
          </text>
        </g>
      ))}
    </svg>
  )
}

/**
 * Where a swipe goes, drawn over the stage before the first throw: the
 * hand that throws next on its side, the other side after it. Over a game
 * over (a swipe from the wrong side) only the outlines show, without their
 * words, so the banner saying what happened stays readable.
 */
export function SwipeZones({
  activeHand,
  labelled = true,
}: {
  activeHand: number
  labelled?: boolean
}) {
  const { t } = useTranslation()
  // Hand 0 is drawn on the right of the screen, hand 1 on the left.
  const zone = (hand: 0 | 1) => {
    const active = hand === activeHand
    return (
      <Stack
        key={hand}
        gap={2}
        align="center"
        justify="flex-end"
        pb="md"
        style={{
          flex: 1,
          border: `2px dashed ${themeVar(accentColor)}`,
          borderRadius: 'var(--mantine-radius-md)',
          background: active
            ? `color-mix(in srgb, ${themeVar(accentColor, 'light')} 45%, transparent)`
            : undefined,
          borderStyle: active ? 'solid' : 'dashed',
        }}
      >
        {labelled && (
          <>
            <SwipeUpIcon size={28} aria-hidden />
            <Text size="sm" fw={500}>
              {active ? t('game.swipe') : t('game.thenFromHere')}
            </Text>
          </>
        )}
      </Stack>
    )
  }
  return (
    <Group
      gap="xs"
      wrap="nowrap"
      align="stretch"
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
    >
      {zone(1)}
      {zone(0)}
    </Group>
  )
}
