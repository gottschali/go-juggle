import { newArrivalCounts, type JugglingCard } from '../lib/jugglingCards'
import { cardColors, themeVar } from '../colors'

const WIDTH = 120
const HEIGHT = 120
const TOP_Y = 16
const BOTTOM_Y = 90
const GROUND_Y = 108
const LEFT_X = 26
const RIGHT_X = 94
const CENTER_X = 60
const NODE_RADIUS = 8

function nodeYPositions(count: number): number[] {
  if (count === 0) return []
  if (count === 1) return [(TOP_Y + BOTTOM_Y) / 2]
  return Array.from({ length: count }, (_, i) => BOTTOM_Y - i * ((BOTTOM_Y - TOP_Y) / (count - 1)))
}

interface JugglingCardDiagramProps {
  card: JugglingCard
  size?: number
  /** Draw a stub from each arrival node to the left edge, to butt up against a preceding card in a strip. */
  connectPrev?: boolean
  /** Draw a stub from each departure node to the right edge, to butt up against a following card in a strip. */
  connectNext?: boolean
}

/**
 * Renders one Butler-Choi-Kim-Seo juggling card as an SVG diagram: arrival
 * groups on the left, departure groups on the right, and (for a throw card)
 * a ground node where the bottom group is caught and re-thrown. Reusable
 * standalone, e.g. `<JugglingCardDiagram card={card} />`.
 */
export function JugglingCardDiagram({
  card,
  size = 96,
  connectPrev,
  connectNext,
}: JugglingCardDiagramProps) {
  const { arrival, departure, continuations, isThrow } = card
  const arrivalY = nodeYPositions(arrival.length)
  const departureY = nodeYPositions(departure.length)
  const newArrivals = newArrivalCounts(card)

  const paths: { key: string; d: string; color: string }[] = []

  if (connectPrev) {
    arrivalY.forEach((y, i) => {
      paths.push({
        key: `stub-a-${i}`,
        d: `M 0 ${y} L ${LEFT_X} ${y}`,
        color: themeVar(cardColors.prop),
      })
    })
  }
  if (connectNext) {
    departureY.forEach((y, i) => {
      paths.push({
        key: `stub-d-${i}`,
        d: `M ${RIGHT_X} ${y} L ${WIDTH} ${y}`,
        color: themeVar(cardColors.prop),
      })
    })
  }

  arrival.forEach((_, i) => {
    const y0 = arrivalY[i]
    if (isThrow && i === 0) {
      paths.push({
        key: `ground-${i}`,
        d: `M ${LEFT_X} ${y0} Q ${(LEFT_X + CENTER_X) / 2} ${(y0 + GROUND_Y) / 2}, ${CENTER_X} ${GROUND_Y}`,
        color: themeVar(cardColors.throw),
      })
      return
    }
    const departureIndex = isThrow ? continuations[i - 1] : i
    const y1 = departureY[departureIndex]
    paths.push({
      key: `continue-${i}`,
      d: `M ${LEFT_X} ${y0} Q ${CENTER_X} ${(y0 + y1) / 2}, ${RIGHT_X} ${y1}`,
      color: themeVar(cardColors.prop),
    })
  })

  if (isThrow) {
    for (const [departureIndex] of newArrivals) {
      const y1 = departureY[departureIndex]
      paths.push({
        key: `new-${departureIndex}`,
        d: `M ${CENTER_X} ${GROUND_Y} Q ${(CENTER_X + RIGHT_X) / 2} ${(GROUND_Y + y1) / 2}, ${RIGHT_X} ${y1}`,
        color: themeVar(cardColors.throw),
      })
    }
  }

  const cardLabel = `Card: ${arrival.join(',') || 'empty'} to ${departure.join(',') || 'empty'}${isThrow ? ', throw' : ', no throw'}`

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      width={size}
      height={size}
      role="img"
      aria-label={cardLabel}
    >
      {paths.map((p) => (
        <path key={p.key} d={p.d} stroke={p.color} strokeWidth={2} fill="none" />
      ))}
      {arrival.map((value, i) => (
        <CardNode
          key={`a${i}`}
          x={LEFT_X}
          y={arrivalY[i]}
          value={value}
          color={isThrow && i === 0 ? themeVar(cardColors.active) : themeVar(cardColors.prop)}
        />
      ))}
      {departure.map((value, i) => (
        <CardNode
          key={`d${i}`}
          x={RIGHT_X}
          y={departureY[i]}
          value={value}
          color={themeVar(cardColors.prop)}
        />
      ))}
      {isThrow && (
        <circle
          cx={CENTER_X}
          cy={GROUND_Y}
          r={NODE_RADIUS * 0.75}
          fill={themeVar(cardColors.throw)}
          stroke="var(--mantine-color-body)"
          strokeWidth={1.5}
        />
      )}
    </svg>
  )
}

function CardNode({ x, y, value, color }: { x: number; y: number; value: number; color: string }) {
  return (
    <g>
      <circle
        cx={x}
        cy={y}
        r={NODE_RADIUS}
        fill={color}
        stroke="var(--mantine-color-body)"
        strokeWidth={1.5}
      />
      <text
        x={x}
        y={y}
        textAnchor="middle"
        dy="0.32em"
        fontSize={11}
        fontWeight={700}
        fill="var(--mantine-color-white)"
      >
        {value}
      </text>
    </g>
  )
}
