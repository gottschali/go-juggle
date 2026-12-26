import type { PropType } from '@gojuggle/animator-three'
import { Box, Flex } from '@mantine/core'
import { useIntersection } from '@mantine/hooks'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, type ReactNode } from 'react'
import { useMotionGate } from '../hooks/useMotionGate'
import { orbitColor } from '../lib/orbitColors'
import {
  FIGURE,
  previewQueries,
  sampleFrame,
  sampleSpins,
  STILL_SECONDS,
} from '../lib/patternPreview'
import { HAND_HALF_WIDTH, type PreviewModel, type PreviewMotion } from '../lib/previewModel'

// Previews play at this share of the pattern's tempo, as slow as the 3D
// animator's default speed or slower, so the eye can follow a ball.
const SPEED = 0.3

// Previews redraw at most this often: small dots move smoothly enough at
// 30 frames a second, and a page of cards does half the work.
const FRAME_MS = 1000 / 30

/** What a preview draws its props as: a ball (and a teapot) as a dot. */
type PreviewProp = 'ball' | 'club' | 'ring'
const previewProp = (prop: PropType | undefined): PreviewProp =>
  prop === 'club' || prop === 'ring' ? prop : 'ball'

// Clubs and rings are seen a little from above, so the depth of a club
// turning end over end, or of a ring standing face to the side, shows: a
// centimetre forward is this far right and down in the view.
const DEPTH = [0.35, 0.3] as const
// A club (in ball radii) and its outline, along its length (x, the knob at
// -0.45 and the top at 0.55 of it, centred where it balances) and across
// (y, the body's half width at 1).
const CLUB_LENGTH = 6
const CLUB_WIDTH = 0.7
const CLUB_OUTLINE =
  'M-0.45 -0.35 L-0.4 -0.18 L-0.1 -0.2 Q0.1 -0.5 0.3 -1 Q0.55 -0.8 0.55 0 Q0.55 0.8 0.3 1 Q0.1 0.5 -0.1 0.2 L-0.4 0.18 L-0.45 0.35 Z'
// A ring's radius and band (in ball radii); thrown face to the side, it
// stands across the view's depth.
const RING_RADIUS = 2.2
const RING_BAND = 0.45
// The room clubs and rings need beyond a ball's at the edges of the view, in ball radii.
const PROP_ROOM = 2.5

/** A ring standing face to the side, as the view sees it: a slanted ellipse round (0, 0). */
function ringOutline(ballR: number) {
  const r = RING_RADIUS * ballR
  const pts = Array.from({ length: 24 }, (_, k) => {
    const [c, s] = [Math.cos((k * Math.PI) / 12), Math.sin((k * Math.PI) / 12)]
    return `${(r * DEPTH[0] * c).toFixed(2)} ${(r * (DEPTH[1] * c - s)).toFixed(2)}`
  })
  return `M${pts.join(' L')} Z`
}

// The stick figure's line width on screen, whatever the pattern's scale.
const FIGURE_STROKE_PX = 2.5

// How far an elbow follows its hand across, the upper arm swinging with it.
const ELBOW_FOLLOWS = 0.4

/**
 * Where an arm's elbow goes, from its shoulder toward its hand (view
 * points): seen from the front, the upper arm hangs down by the body, its
 * length below the shoulder, swung a little toward the hand, and the
 * forearm reaches forward (foreshortened) to the hand.
 */
function elbow(sx: number, sy: number, hx: number, hy: number): [number, number] {
  const ex = sx + ELBOW_FOLLOWS * (hx - sx)
  const down = Math.sqrt(Math.max(0, FIGURE.upperArm ** 2 - (ex - sx) ** 2))
  return [ex, Math.min(sy + down, Math.max(sy, hy))]
}

/** A drawn preview: its model, its SVG elements, and buffers for one frame. */
interface Running {
  model: PreviewModel
  prop: PreviewProp
  props: SVGElement[]
  hands: SVGLineElement[]
  /** The stick figure's arms, shoulder to elbow to hand, if it has one. */
  arms: SVGPolylineElement[]
  frame: Float64Array
  spins: Float64Array
}

function draw({ model, prop, props, hands, arms, frame, spins }: Running, seconds: number) {
  sampleFrame(model, seconds, frame)
  if (prop === 'club') sampleSpins(model, seconds, spins)
  props.forEach((el, i) => {
    const [x, y] = [frame[2 * i].toFixed(1), frame[2 * i + 1].toFixed(1)]
    if (prop === 'ball') {
      el.setAttribute('cx', x)
      el.setAttribute('cy', y)
    } else if (prop === 'ring') {
      el.setAttribute('transform', `translate(${x} ${y})`)
    } else {
      // The club's length turned from forward up (and back) by its spin, its
      // width across that as the view shows it.
      const [c, s] = [Math.cos(spins[i]), Math.sin(spins[i])]
      const [ax, ay] = [DEPTH[0] * c, DEPTH[1] * c - s]
      const k = Math.hypot(ax, ay)
      const [l, w] = [CLUB_LENGTH * model.ballR, CLUB_WIDTH * model.ballR]
      const m = [ax * l, ay * l, (-ay / k) * w, (ax / k) * w].map((v) => v.toFixed(2))
      el.setAttribute('transform', `matrix(${m.join(' ')} ${x} ${y})`)
    }
  })
  // A hand is a short bar under the ball it holds, or where an arm ends.
  const w = model.ballR * HAND_HALF_WIDTH
  const below = model.ballR * 1.1
  arms.forEach((el, h) => {
    const [sx, sy] = FIGURE.shoulders[h]
    const [hx, hy] = [frame[2 * (props.length + h)], frame[2 * (props.length + h) + 1] + below]
    const [ex, ey] = elbow(sx, sy, hx, hy)
    el.setAttribute('points', [sx, sy, ex, ey, hx, hy].map((v) => v.toFixed(1)).join(' '))
  })
  hands.forEach((el, h) => {
    const x = frame[2 * (props.length + h)]
    const y = (frame[2 * (props.length + h) + 1] + below).toFixed(1)
    el.setAttribute('x1', (x - w).toFixed(1))
    el.setAttribute('x2', (x + w).toFixed(1))
    el.setAttribute('y1', y)
    el.setAttribute('y2', y)
  })
}

// One animation loop for every preview on the page: each visible preview
// joins `running`, and the loop runs while any has and the tab is shown.
const running = new Set<Running>()
let rafId = 0
let lastDrawn = 0

function tick(now: number) {
  rafId = 0
  if (now - lastDrawn >= FRAME_MS) {
    lastDrawn = now
    for (const r of running) draw(r, (SPEED * now) / 1000)
  }
  schedule()
}

function schedule() {
  if (rafId || running.size === 0 || document.hidden) return
  rafId = requestAnimationFrame(tick)
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      cancelAnimationFrame(rafId)
      rafId = 0
    } else schedule()
  })
}

/**
 * A small animation of a siteswap, its balls and hands as dots and bars
 * (or its clubs and rings, simply drawn), for a card. It parses and builds the pattern only once the card scrolls
 * into view, moves only while in view, and with reduced motion stands still
 * until the pointer rests on it. A pattern the animator cannot draw takes no space once that is
 * known.
 */
export function PatternPreview({
  pattern,
  heights,
  motion,
  size = 56,
  prop: propType,
  figure = false,
}: {
  pattern: string
  /** The pattern's throw heights, when known: skips parsing it (and the wasm module). */
  heights?: number[]
  /** How the hands move and how fast, e.g. a trick's own animation; the animator's defaults if left out. */
  motion?: PreviewMotion
  size?: number
  /** What is juggled: balls if left out; clubs turn end over end, rings stand face to the side. */
  prop?: PropType
  /** Draw a stick figure juggling them, its arms reaching to the hands. */
  figure?: boolean
}) {
  const prop = previewProp(propType)
  const { ref, entry } = useIntersection<HTMLDivElement>({ rootMargin: '64px' })
  const visible = entry?.isIntersecting ?? false
  const { playing, hoverProps } = useMotionGate()
  const { data: model } = useQuery({
    ...(heights
      ? previewQueries.heights(heights, figure)
      : previewQueries.model(pattern, motion, figure)),
    enabled: visible,
  })
  const svgRef = useRef<SVGSVGElement>(null)

  useEffect(() => {
    const svg = svgRef.current
    if (!model || !svg) return
    const r: Running = {
      model,
      prop,
      props: [...svg.querySelectorAll<SVGElement>('[data-prop]')],
      hands: [...svg.querySelectorAll<SVGLineElement>('line[data-hand]')],
      arms: [...svg.querySelectorAll<SVGPolylineElement>('polyline[data-arm]')],
      frame: new Float64Array(2 * (model.orbits.length + 2)),
      spins: new Float64Array(model.orbits.length),
    }
    draw(r, playing ? (SPEED * performance.now()) / 1000 : STILL_SECONDS)
    if (!playing || !visible) return
    running.add(r)
    schedule()
    return () => {
      running.delete(r)
    }
  }, [model, prop, figure, visible, playing])

  // Nothing to draw: give the space back rather than hold it empty.
  if (model === null) return null
  const { view, ballR, orbits } = model ?? { view: null, ballR: 0, orbits: [] }
  // The view grown by the room clubs and rings take, and up to the figure's head.
  const room = prop === 'ball' ? 0 : PROP_ROOM * ballR
  const box = view && {
    x: view.x - room,
    y: view.y - room,
    size: view.size + 2 * room,
  }
  if (box && figure) {
    const top = FIGURE.head.y - FIGURE.head.r - ballR
    const grow = Math.max(0, box.y - top)
    Object.assign(box, { x: box.x - grow / 2, y: box.y - grow, size: box.size + grow })
  }
  const line = { stroke: 'var(--mantine-color-dimmed)', strokeLinecap: 'round' } as const
  return (
    <Box ref={ref} w={size} h={size} style={{ flexShrink: 0 }} aria-hidden {...hoverProps}>
      {view ? (
        <svg
          ref={svgRef}
          width={size}
          height={size}
          viewBox={`${box!.x} ${box!.y} ${box!.size} ${box!.size}`}
          display="block"
        >
          {figure ? (
            <g
              fill="none"
              strokeWidth={(FIGURE_STROKE_PX * box!.size) / size}
              strokeLinejoin="round"
              {...line}
            >
              <circle cx={FIGURE.head.x} cy={FIGURE.head.y} r={FIGURE.head.r} />
              <polyline
                points={[...FIGURE.shoulders[0], ...FIGURE.neck, ...FIGURE.shoulders[1]].join(' ')}
              />
              <line x1={FIGURE.neck[0]} y1={FIGURE.neck[1]} x2={0} y2={box!.y + box!.size} />
              {[0, 1].map((hand) => (
                <polyline key={hand} data-arm />
              ))}
            </g>
          ) : null}
          {/* the figure's arms show its hands; without it, a bar under each */}
          {figure
            ? null
            : [0, 1].map((hand) => (
                <line key={hand} data-hand strokeWidth={ballR * 0.6} {...line} />
              ))}
          {orbits.map((orbit, i) =>
            prop === 'ball' ? (
              <circle key={i} data-prop r={ballR} fill={orbitColor(orbit)} />
            ) : prop === 'ring' ? (
              <path
                key={i}
                data-prop
                d={ringOutline(ballR)}
                fill="none"
                stroke={orbitColor(orbit)}
                strokeWidth={RING_BAND * ballR}
                strokeLinejoin="round"
              />
            ) : (
              <path key={i} data-prop d={CLUB_OUTLINE} fill={orbitColor(orbit)} />
            ),
          )}
        </svg>
      ) : null}
    </Box>
  )
}

/**
 * Content with a pattern's preview beside it: on its right where there is
 * room, above it, centred, on a phone, where a column beside it would
 * squeeze the content.
 */
export function WithPatternPreview({
  pattern,
  motion,
  prop,
  figure,
  size = 112,
  children,
}: {
  pattern: string | null
  motion?: PreviewMotion
  prop?: PropType
  figure?: boolean
  size?: number
  children: ReactNode
}) {
  if (!pattern) return children
  return (
    <Flex
      direction={{ base: 'column', sm: 'row-reverse' }}
      align={{ base: 'center', sm: 'flex-start' }}
      gap="sm"
    >
      <PatternPreview pattern={pattern} motion={motion} prop={prop} figure={figure} size={size} />
      <Box w="100%" miw={0} style={{ flex: 1 }}>
        {children}
      </Box>
    </Flex>
  )
}
