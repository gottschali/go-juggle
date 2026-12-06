import { useState } from 'react'
import { paintColors } from '../../colors'

/** One line drawn with one pen, as points in pixels of the video's picture. */
export interface Stroke {
  color: string
  points: [x: number, y: number][]
}

export interface Paint {
  /** Whether the picture takes drawing now; the strokes stay shown when it does not. */
  on: boolean
  setOn: (on: boolean) => void
  color: string
  setColor: (color: string) => void
  strokes: readonly Stroke[]
  /** Starts a line at a point of the picture, in pixels. */
  begin: (point: [number, number]) => void
  /** Carries the line on to a point. */
  extend: (point: [number, number]) => void
  /** Takes the last line away. */
  undo: () => void
  clear: () => void
}

/** The line's width in pixels of a picture of this height. */
export const strokeWidth = (height: number) => Math.max(3, Math.round(height * 0.006))

/**
 * The coach's drawing on a replay: freehand lines in a few colours, kept
 * in the picture's own pixels so they stay on what they mark when the view
 * is cropped, mirrored or the window changes size. A new replay starts
 * with a clean picture.
 */
export function usePaint(replayId: string | undefined): Paint {
  const [on, setOn] = useState(false)
  const [color, setColor] = useState(paintColors[0])
  const [strokes, setStrokes] = useState<readonly Stroke[]>([])
  const [seen, setSeen] = useState(replayId)
  if (seen !== replayId) {
    setSeen(replayId)
    setStrokes([])
    setOn(false)
  }
  return {
    on,
    setOn,
    color,
    setColor,
    strokes,
    begin: (point) => setStrokes((all) => [...all, { color, points: [point] }]),
    extend: (point) =>
      setStrokes((all) => {
        const last = all[all.length - 1]
        if (!last) return all
        return [...all.slice(0, -1), { ...last, points: [...last.points, point] }]
      }),
    undo: () => setStrokes((all) => all.slice(0, -1)),
    clear: () => setStrokes([]),
  }
}

/** Draws the strokes on a canvas of the picture's size. */
export function drawStrokes(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  strokes: readonly Stroke[],
  width: number,
  height: number,
) {
  ctx.clearRect(0, 0, width, height)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.lineWidth = strokeWidth(height)
  for (const { color, points } of strokes) {
    ctx.strokeStyle = ctx.fillStyle = color
    if (points.length === 1) {
      ctx.beginPath()
      ctx.arc(points[0][0], points[0][1], ctx.lineWidth / 2, 0, 2 * Math.PI)
      ctx.fill()
      continue
    }
    ctx.beginPath()
    points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)))
    ctx.stroke()
  }
}

/** The strokes as a picture of their own, for a download to lay over each frame. */
export function strokesImage(
  strokes: readonly Stroke[],
  width: number,
  height: number,
): OffscreenCanvas | undefined {
  if (!strokes.length) return undefined
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d')
  if (!ctx) return undefined
  drawStrokes(ctx, strokes, width, height)
  return canvas
}
