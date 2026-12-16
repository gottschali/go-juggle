import { accentColor, neutralColor, themeVar } from '../colors'
import { propColor } from '../lib/orbitColors'
import type { GameState } from '../lib/siteswapGame/engine'
import {
  ballPosition,
  fallenPosition,
  FIGURE,
  handPosition,
  physicsBeatSeconds,
  STAGE,
} from '../lib/siteswapGame/stage'
import { useTranslation } from 'react-i18next'

interface SiteswapGameStageProps {
  state: GameState
  /** Time in beats since the first throw; the balls are drawn where it puts them. */
  beat: number
  /** The hand that throws next, drawn in the accent color so a swipe knows where to start. */
  activeHand?: 0 | 1
  /** The tallest throw the stage should have room for, when more than the state's own. */
  minHeight?: number
  /** Fill the height of the parent instead of capping it, for the full screen view. */
  fill?: boolean
}

/** A ball is about 7 cm across. */
const BALL_RADIUS_CM = 3.8

/**
 * The juggler and the balls of a Siteswap Game run, drawn from the game state
 * and a beat clock with the animator's hand paths, ballistic flights and body
 * model. Only draws: the game's clock and keys live in the panel.
 */
export function SiteswapGameStage({
  state,
  beat,
  activeHand,
  minHeight = 5,
  fill = false,
}: SiteswapGameStageProps) {
  const { t } = useTranslation()
  const beatSeconds = physicsBeatSeconds(Math.max(state.peak, minHeight))
  // A run that ended on a ball nobody threw lets that ball fall; the others are caught.
  const over = state.status === 'over'
  // A finished run plays on too: the balls still in the air come down into the hands.
  const ended = over || state.status === 'complete'
  const droppedId =
    over && (state.reason === 'too-slow' || state.reason === 'dropped')
      ? state.flights.find((f) => f.landBeat === state.beat)?.id
      : undefined
  const outline = themeVar(neutralColor, 'light-color')
  const [shoulderA, shoulderB] = FIGURE.shoulders
  const [hipA, hipB] = FIGURE.hips
  return (
    <svg
      viewBox={`${STAGE.xMin} ${-STAGE.zMax} ${STAGE.xMax - STAGE.xMin} ${STAGE.zMax - STAGE.zMin}`}
      role="img"
      aria-label={t('siteswapGame.jugglerWithLengthBalls', 'Juggler with {{length}} balls', {
        length: state.flights.length,
      })}
      style={fill ? { width: '100%', height: '100%' } : { width: '100%', maxHeight: '60vh' }}
    >
      {/* The scene is z up; flip it to the screen's y down. */}
      <g transform="scale(1 -1)" fill="none" stroke={outline} strokeWidth={1.5}>
        <polygon
          points={[shoulderA, shoulderB, hipB, hipA].map((p) => `${p.x},${p.z}`).join(' ')}
          strokeLinejoin="round"
        />
        <circle cx={FIGURE.head.x} cy={FIGURE.head.z} r={FIGURE.head.radius} />
        {[0, 1].map((hand) => {
          const { x, z } = handPosition(hand, beat)
          const active = hand === activeHand
          return (
            <circle
              key={hand}
              cx={x}
              cy={z}
              r={4.5}
              stroke={active ? themeVar(accentColor) : undefined}
              strokeWidth={active ? 3 : undefined}
            />
          )
        })}
        {state.flights.map((flight) => {
          const { x, z } =
            flight.id === droppedId
              ? fallenPosition(flight, beat, beatSeconds)
              : ballPosition(flight, beat, beatSeconds, ended)
          return (
            <circle
              key={flight.id}
              cx={x}
              cy={z}
              r={BALL_RADIUS_CM}
              fill={propColor(flight.id)}
              stroke="none"
            />
          )
        })}
      </g>
    </svg>
  )
}
