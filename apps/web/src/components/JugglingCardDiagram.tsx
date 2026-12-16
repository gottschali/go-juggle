import { useId, useMemo, useRef, useState } from 'react'
import { newArrivalCounts, type JugglingCard } from '../lib/jugglingCards'
import { ActionIcon } from '@mantine/core'
import { DragHandleIcon } from '../icons'
import { neutralColor } from '../colors'
import { orbitColor } from '../lib/orbitColors'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'

/** Horizontal distance between two states (the width of one card), in drawing units. */
const COL = 64
/** How far the drawing runs on past the first and last state, fading out. */
const STUB = 30
const ROW = 28
/** From the lowest group down to the hand's level, where balls are caught and thrown. */
const GROUND_GAP = 30
const NUMBERS_GAP = 22
/** The narrowest a card may be drawn, in pixels; wider strips scroll rather than shrink. */
const MIN_COL_PX = 64
/** Half the space left between two cards drawn as paper, in drawing units: small, so that cards fit close. */
const CARD_GAP = 2.5
/** How far a knob's round head reaches past its neck, which sets how deeply knob and socket lock. */
const KNOB_DEPTH = 5
const CORNER = 8

/**
 * The jigsaw knob of a group of `size` props: the radius of its round head and
 * half the width of its neck. A knob and the socket it fits are the same shape,
 * CARD_GAP apart; a bigger group has a bigger knob, so two states fit only if every group does.
 */
function knobOf(size: number): { head: number; neck: number } {
  const head = 9.5 + 2.2 * (size - 1)
  return { head, neck: Math.sqrt(head * head - KNOB_DEPTH * KNOB_DEPTH) }
}

const PAPER = 'var(--mantine-color-default)'
const ACCENT = 'var(--color-accent)'
const AXIS = 'var(--mantine-color-default-border)'
const NODE_FILL = 'var(--mantine-color-body)'
const DIMMED = 'var(--mantine-color-dimmed)'
const MONO = 'var(--mantine-font-family-monospace, ui-monospace, monospace)'

interface Segment {
  key: string
  d: string
  /** The node whose path (orbit) the segment belongs to. */
  node: string
  /** The card the line is part of; null for the lines running on past the ends. */
  card: number | null
}

interface GroupNode {
  key: string
  x: number
  y: number
  size: number
}

interface CardsLayout {
  width: number
  height: number
  groundY: number
  numbersY: number | null
  segments: Segment[]
  groups: GroupNode[]
  /** The hand's level, where a throw card catches and throws, one per card (null for a card with no throw). */
  grounds: ({ key: string; x: number } | null)[]
  /** The path each node is on, numbered in order of first appearance. */
  pathOf: Map<string, number>
  /** How far the drawing runs on past the first and last state. */
  stub: number
  /** The outline of each card's paper: knobs on the right for the state it leaves, sockets on the left for the one it needs. */
  papers: string[]
}

const stateKey = (column: number, row: number) => `s${column}-${row}`
const groundKey = (card: number) => `g${card}`

/**
 * The cards joined into one picture. Each state between two cards is a column
 * of groups (the soonest to land at the bottom), a card is the lines from one
 * column to the next, and a throw card drops its lowest group to the hand's
 * level and sends it up again as new groups. Lines that belong to one ball's
 * flights, followed from catch to throw to catch, are one path.
 */
function layoutCards(
  cards: JugglingCard[],
  cyclic: boolean,
  numbers: boolean,
  stub: number,
): CardsLayout | null {
  if (cards.length === 0) return null
  const columns = cards.length + 1
  const state = (column: number) =>
    column < cards.length ? cards[column].arrival : cards.at(-1)!.departure
  const rows = Math.max(1, ...Array.from({ length: columns }, (_, c) => state(c).length))
  const widest = Math.max(
    ...Array.from({ length: columns }, (_, c) =>
      Math.max(0, ...state(c).map((n) => knobOf(n).neck)),
    ),
  )
  const top = 2
  const firstRow = top + CORNER + widest + 4
  const bottomY = firstRow + (rows - 1) * ROW
  const groundY = bottomY + GROUND_GAP
  const xOf = (column: number) => stub + column * COL
  const yOf = (row: number) => bottomY - row * ROW
  const width = 2 * stub + cards.length * COL

  // paths: nodes joined by lines are on one path
  const parent = new Map<string, string>()
  const find = (a: string): string => {
    if (!parent.has(a)) parent.set(a, a)
    const p = parent.get(a)!
    if (p === a) return a
    const root = find(p)
    parent.set(a, root)
    return root
  }
  const join = (a: string, b: string) => parent.set(find(a), find(b))

  const segments: Segment[] = []
  const grounds: CardsLayout['grounds'] = []

  const runOn = (key: string, node: string, x0: number, x1: number, y: number) =>
    segments.push({ key, d: `M ${x0} ${y} L ${x1} ${y}`, node, card: null })

  cards.forEach((card, i) => {
    const x0 = xOf(i)
    const x1 = xOf(i + 1)
    const xm = (x0 + x1) / 2
    const out = (row: number) => stateKey(i + 1, row)
    const into = (row: number) => stateKey(i, row)

    card.arrival.forEach((_, j) => {
      if (card.isThrow && j === 0) {
        join(into(0), groundKey(i))
        segments.push({
          key: `c${i}-down`,
          d: `M ${x0} ${yOf(0)} Q ${xm} ${yOf(0)} ${xm} ${groundY}`,
          node: into(0),
          card: i,
        })
        return
      }
      const k = card.isThrow ? card.continuations[j - 1] : j
      join(into(j), out(k))
      segments.push({
        key: `c${i}-${j}`,
        d: `M ${x0} ${yOf(j)} C ${xm} ${yOf(j)}, ${xm} ${yOf(k)}, ${x1} ${yOf(k)}`,
        node: into(j),
        card: i,
      })
    })

    if (card.isThrow) {
      for (const [k] of newArrivalCounts(card)) {
        join(groundKey(i), out(k))
        segments.push({
          key: `c${i}-up${k}`,
          d: `M ${xm} ${groundY} Q ${xm} ${yOf(k)} ${x1} ${yOf(k)}`,
          node: out(k),
          card: i,
        })
      }
      grounds.push({ key: groundKey(i), x: xm })
    } else {
      grounds.push(null)
    }
  })

  // the pattern goes on after the last card as it did before the first
  const first = cards[0].arrival
  const last = cards.at(-1)!.departure
  if (cyclic) first.forEach((_, row) => join(stateKey(0, row), stateKey(cards.length, row)))
  first.forEach((_, row) => runOn(`in${row}`, stateKey(0, row), 0, xOf(0), yOf(row)))
  last.forEach((_, row) =>
    runOn(`out${row}`, stateKey(cards.length, row), xOf(cards.length), width, yOf(row)),
  )

  const groups: GroupNode[] = []
  for (let c = 0; c < columns; c++) {
    state(c).forEach((size, row) =>
      groups.push({ key: stateKey(c, row), x: xOf(c), y: yOf(row), size }),
    )
  }

  const numbered = new Map<string, number>()
  const pathOf = new Map<string, number>()
  const nodes = [...groups.map((g) => g.key), ...grounds.flatMap((g) => (g ? [g.key] : []))]
  for (const node of nodes) {
    const root = find(node)
    if (!numbered.has(root)) numbered.set(root, numbered.size)
    pathOf.set(node, numbered.get(root)!)
  }

  const height = groundY + (numbers ? NUMBERS_GAP + 12 : 12)

  // the paper of card i: its right edge has a knob for each group it leaves,
  // its left edge a socket for each group it needs, so a card fits against the
  // next only where the state between them is the same
  const papers = cards.map((card, i) => {
    const xl = xOf(i) + CARD_GAP
    const xr = xOf(i + 1) - CARD_GAP
    const bottom = height - 2
    let d = `M ${xl + CORNER} ${top} H ${xr - CORNER} Q ${xr} ${top} ${xr} ${top + CORNER}`
    // down the right edge, the highest group first
    for (let row = card.departure.length - 1; row >= 0; row--) {
      const { head, neck } = knobOf(card.departure[row])
      d += ` L ${xr} ${yOf(row) - neck} A ${head} ${head} 0 1 1 ${xr} ${yOf(row) + neck}`
    }
    d += ` L ${xr} ${bottom - CORNER} Q ${xr} ${bottom} ${xr - CORNER} ${bottom} H ${xl + CORNER}`
    d += ` Q ${xl} ${bottom} ${xl} ${bottom - CORNER}`
    // up the left edge, the soonest group first
    for (let row = 0; row < card.arrival.length; row++) {
      const { head, neck } = knobOf(card.arrival[row])
      d += ` L ${xl} ${yOf(row) + neck} A ${head} ${head} 0 1 0 ${xl} ${yOf(row) - neck}`
    }
    return `${d} L ${xl} ${top + CORNER} Q ${xl} ${top} ${xl + CORNER} ${top} Z`
  })

  return {
    width,
    height,
    stub,
    papers,
    groundY,
    numbersY: numbers ? groundY + NUMBERS_GAP : null,
    segments,
    groups,
    grounds,
    pathOf,
  }
}

const describe = (card: JugglingCard) =>
  i18next.t('jugglingCards.arrivalToDepartureVal', '{{arrival}} to {{departure}}{{val}}', {
    arrival: card.arrival.join(',') || i18next.t('shared.empty2', 'empty'),
    departure: card.departure.join(',') || i18next.t('shared.empty2', 'empty'),
    val: card.isThrow
      ? i18next.t('jugglingCards.throw3', ', throw')
      : i18next.t('jugglingCards.noThrow', ', no throw'),
  })

export interface JugglingCardsDiagramProps {
  /** The cards left to right, each starting where the one before ended. */
  cards: JugglingCard[]
  /**
   * The pattern repeats: what leaves the last card is what the first one
   * catches, so a path that runs off the right edge is the one coming in on the
   * left. Default false (the cards may not close).
   */
  cyclic?: boolean
  /** Number the cards under the hand's level, as the ladder numbers its beats. Default false. */
  numbered?: boolean
  /** Draw each card as a piece of dashed-edge paper, to show the cards are separate and can be rearranged. Default true. */
  framed?: boolean
  /** What the diagram shows, for a screen reader. */
  label?: string
  /** Called with the card under the pointer, or null when it leaves, so a list of the cards can light up in step. */
  onHoverCard?: (index: number | null) => void
  /** A card to light up from outside, as if the pointer were on it. */
  highlightCard?: number | null
  /**
   * Makes the cards rearrangeable: each gets a handle under it (with the card
   * numbers on) that is dragged sideways, or moved with the arrow keys, and this
   * is called with the card's old and new place. Needs `numbered`.
   */
  onMove?: (from: number, to: number) => void
}

/**
 * Butler-Choi-Kim-Seo juggling cards drawn like the siteswap ladder: states
 * as columns of groups, each card the lines to the next state, and a throw
 * card drops its lowest group to the hand and throws it up again. Lines are
 * coloured by the path of the ball they belong to, and pointing at a line, a
 * group or a card lights up its whole path and fades the rest.
 *
 * It scales to the width it is given and centres, but a long strip stops
 * shrinking once the cards would be hard to read and scrolls inside its own
 * box instead. For one card (the palette) pass a single-element `cards`.
 */
export function JugglingCardsDiagram({
  cards,
  cyclic = false,
  numbered = false,
  framed = true,
  label,
  onHoverCard,
  highlightCard = null,
  onMove,
}: JugglingCardsDiagramProps) {
  const { t } = useTranslation()
  const [hovered, setHovered] = useState<number | null>(null)
  // a card being dragged: which, and how far it is from its place in drawing units
  const [drag, setDrag] = useState<{ index: number; dx: number; scale: number } | null>(null)
  const dragStart = useRef(0)
  const box = useRef<HTMLDivElement>(null)
  const [cardHover, setCardHover] = useState<number | null>(null)
  const maskId = useId()
  const layout = useMemo(
    () => layoutCards(cards, cyclic, numbered, cards.length === 1 ? 24 : STUB),
    [cards, cyclic, numbered],
  )
  if (!layout) return null
  const { width, height, stub, groundY, numbersY, segments, groups, grounds, pathOf, papers } =
    layout

  const fromCard = (index: number | null): number | null => {
    if (index === null) return null
    const ground = grounds[index]
    if (ground) return pathOf.get(ground.key) ?? null
    // a card that throws nothing: the path of what it carries across, if one
    return pathOf.get(stateKey(index, 0)) ?? null
  }
  const scrolls = cards.length > 6
  // after a move the card has a new place; keep the keyboard on its handle
  const move = (from: number, to: number) => {
    onMove?.(from, to)
    requestAnimationFrame(() =>
      box.current?.querySelector<HTMLElement>(`[data-handle="${to}"]`)?.focus(),
    )
  }
  const active = hovered ?? fromCard(highlightCard)
  const pointedCard = cardHover ?? highlightCard
  const setCard = (index: number | null) => {
    setCardHover(index)
    onHoverCard?.(index)
  }

  const segmentsOrdered = [...segments].sort(
    (a, b) => Number(pathOf.get(a.node) === active) - Number(pathOf.get(b.node) === active),
  )
  const lit = (path: number | undefined) => active === null || path === active

  return (
    // a strip that can scroll takes the keyboard too (as soon as it may be narrower than its cards)
    <div
      style={{ overflowX: 'auto', overflowY: 'hidden' }}
      {...(scrolls ? { tabIndex: 0, role: 'region', 'aria-label': 'Juggling cards' } : {})}
    >
      <div
        ref={box}
        style={{
          position: 'relative',
          margin: '0 auto',
          width: '100%',
          minWidth: cards.length * MIN_COL_PX + 2 * 12,
          maxWidth: width * 1.5,
        }}
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={
            label ??
            t('jugglingCards.jugglingCards2', 'Juggling cards: {{cards}}', {
              cards: cards.map((card, i) => `${i + 1}, ${describe(card)}`).join('; '),
            })
          }
          style={{ display: 'block', width: '100%', userSelect: 'none' }}
          onPointerLeave={() => {
            setHovered(null)
            setCard(null)
          }}
        >
          <defs>
            <linearGradient id={`${maskId}-fade`} gradientUnits="userSpaceOnUse" x1="0" x2={width}>
              <stop offset="0" stopColor="black" />
              <stop offset={stub / width} stopColor="white" />
              <stop offset={1 - stub / width} stopColor="white" />
              <stop offset="1" stopColor="black" />
            </linearGradient>
            <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width={width} height={height}>
              <rect x="0" y="0" width={width} height={height} fill={`url(#${maskId}-fade)`} />
            </mask>
          </defs>
          <g mask={`url(#${maskId})`}>
            <line x1={0} y1={groundY} x2={width} y2={groundY} stroke={AXIS} strokeWidth="1.5" />
            {cards.map((_, i) => (
              // each card is a piece of paper of its own, and something to point at as a whole
              <path
                key={`card-${i}`}
                d={papers[i]}
                fill={framed ? PAPER : 'transparent'}
                stroke={framed ? (pointedCard === i ? ACCENT : DIMMED) : 'none'}
                strokeOpacity={pointedCard === i ? 1 : 0.55}
                strokeWidth="1.5"
                strokeDasharray="5 4"
                data-testid={`card-${i}`}
                onPointerEnter={() => {
                  setHovered(fromCard(i))
                  setCard(i)
                }}
              />
            ))}
            {segmentsOrdered.map((s) => {
              const path = pathOf.get(s.node)
              const on = path !== undefined && path === active
              return (
                <g
                  key={s.key}
                  opacity={lit(path) ? 1 : 0.18}
                  onPointerEnter={() => {
                    setHovered(path ?? null)
                    setCard(s.card)
                  }}
                >
                  <path d={s.d} fill="none" stroke="transparent" strokeWidth="14" />
                  <path
                    d={s.d}
                    fill="none"
                    stroke={orbitColor(path ?? 0)}
                    strokeWidth={on ? 3.6 : 2.2}
                    opacity={0.9}
                  />
                </g>
              )
            })}
            {grounds.map((g, i) => {
              if (!g) return null
              const path = pathOf.get(g.key)
              return (
                <circle
                  key={g.key}
                  cx={g.x}
                  cy={groundY}
                  r={4}
                  fill={orbitColor(path ?? 0)}
                  stroke={NODE_FILL}
                  strokeWidth="1.5"
                  opacity={lit(path) ? 1 : 0.35}
                  data-testid={`ground-${i}`}
                />
              )
            })}
            {groups.map((n) => {
              const path = pathOf.get(n.key)
              const color = orbitColor(path ?? 0)
              return (
                <g
                  key={n.key}
                  opacity={lit(path) ? 1 : 0.35}
                  onPointerEnter={() => setHovered(path ?? null)}
                >
                  <circle
                    cx={n.x}
                    cy={n.y}
                    r={n.size > 1 ? 8 : 5}
                    fill={NODE_FILL}
                    stroke={color}
                    strokeWidth="2"
                  />
                  {n.size > 1 ? (
                    // a multiplex: how many props are in the group
                    <text
                      aria-hidden="true"
                      x={n.x}
                      y={n.y + 3.5}
                      textAnchor="middle"
                      fontFamily={MONO}
                      fontSize="10"
                      fontWeight="700"
                      fill={color}
                    >
                      {n.size}
                    </text>
                  ) : null}
                </g>
              )
            })}
          </g>
          {drag && framed ? (
            <path
              d={papers[drag.index]}
              transform={`translate(${drag.dx} 0)`}
              fill={PAPER}
              fillOpacity={0.85}
              stroke={ACCENT}
              strokeWidth="1.5"
              strokeDasharray="5 4"
              pointerEvents="none"
            />
          ) : null}
          {numbersY !== null
            ? cards.map((_, i) => (
                <text
                  key={`number-${i}`}
                  x={stub + i * COL + COL / 2 - (onMove ? 9 : 0)}
                  y={numbersY}
                  textAnchor="middle"
                  fontFamily={MONO}
                  fontSize="9"
                  fill={DIMMED}
                >
                  {i + 1}
                </text>
              ))
            : null}
        </svg>
        {onMove && numbersY !== null
          ? cards.map((_, i) => (
              <ActionIcon
                key={`handle-${i}`}
                data-handle={i}
                size={28}
                color={neutralColor}
                aria-label={t('jugglingCards.moveCardI', 'Move card {{i}}', { i: i + 1 })}
                style={{
                  position: 'absolute',
                  left: `${((stub + i * COL + COL / 2 + 9) / width) * 100}%`,
                  top: `${((numbersY - 3) / height) * 100}%`,
                  transform: `translate(-50%, -50%) translateX(${
                    drag?.index === i ? drag.dx * drag.scale : 0
                  }px)`,
                  cursor: drag?.index === i ? 'grabbing' : 'grab',
                  touchAction: 'none',
                  zIndex: drag?.index === i ? 1 : undefined,
                }}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId)
                  dragStart.current = e.clientX
                  // pixels per drawing unit as it is now
                  setDrag({ index: i, dx: 0, scale: (box.current?.clientWidth ?? width) / width })
                }}
                onPointerMove={(e) => {
                  if (drag?.index === i) {
                    setDrag({ ...drag, dx: (e.clientX - dragStart.current) / drag.scale })
                  }
                }}
                onPointerUp={() => {
                  if (drag?.index !== i) return
                  const to = Math.min(cards.length - 1, Math.max(0, Math.round(i + drag.dx / COL)))
                  setDrag(null)
                  if (to !== i) move(i, to)
                }}
                onPointerCancel={() => setDrag(null)}
                onKeyDown={(e) => {
                  const to = i + (e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0)
                  if (to === i || to < 0 || to >= cards.length) return
                  e.preventDefault()
                  move(i, to)
                }}
              >
                <DragHandleIcon size={14} />
              </ActionIcon>
            ))
          : null}
      </div>
    </div>
  )
}

interface JugglingCardDiagramProps {
  card: JugglingCard
}

/**
 * One card, for a palette or a list: `JugglingCardsDiagram` of a single card.
 * It fills the width it is given (up to a sensible size) instead of having one.
 */
export function JugglingCardDiagram({ card }: JugglingCardDiagramProps) {
  const { t } = useTranslation()
  const cards = useMemo(() => [card], [card])
  return (
    <JugglingCardsDiagram
      cards={cards}
      label={t('jugglingCards.cardDescribe', 'Card: {{describe}}', { describe: describe(card) })}
    />
  )
}
