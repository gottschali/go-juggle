import { flightAt, type VideoAnalysis } from '@gojuggle/video-tracker-react'
import { propColorResolved } from './orbitColors'

/** What the tracker's overlay can show over the video. */
export type Layer = 'paths' | 'hands' | 'peaks'

/** How the overlay draws a ball: the ring round it and the trail behind it. */
export interface OverlayOptions {
  /** Radius of the ring round a ball, in pixels of the screen. */
  radius: number
  /** How long a ball's trail is drawn behind it, seconds. */
  trailSec: number
}

export const DEFAULT_OVERLAY: OverlayOptions = { radius: 7, trailSec: 0.25 }

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

/**
 * Draws what the tracker found at one moment of the video: every ball in
 * the air with its trail, on the parabola fitted to its whole flight, the
 * hands, and the top of each flight, as far as those layers are on.
 * `scale` takes the analysis's pixels to the canvas's, `dpr` sizes the
 * lines and text, `ink` is what the hands are drawn in.
 */
export function drawTrackOverlay(
  ctx: Context,
  {
    result,
    layers,
    options,
    t,
    scale,
    dpr,
    ink,
  }: {
    result: VideoAnalysis
    layers: ReadonlySet<Layer>
    options: OverlayOptions
    t: number
    scale: number
    dpr: number
    ink: string
  },
) {
  ctx.lineCap = 'round'
  const valueOf = new Map(result.analysis.throws.map((thr) => [thr.flight, thr.value]))
  for (const [index, flight] of result.analysis.flights.entries()) {
    if (t < flight.tThrow || t > flight.tCatch) continue
    const color = propColorResolved(flight.ball)
    if (layers.has('peaks')) {
      const { x, y } = flight.apex
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(x * scale, y * scale, 4 * dpr, 0, 2 * Math.PI)
      ctx.fill()
      const value = valueOf.get(index)
      if (value !== undefined) {
        ctx.font = `${12 * dpr}px sans-serif`
        ctx.fillText(String(value), x * scale + 7 * dpr, y * scale - 5 * dpr)
      }
    }
    if (!layers.has('paths')) continue
    const path = (from: number, to: number) => {
      ctx.beginPath()
      const steps = 24
      for (let k = 0; k <= steps; k++) {
        const p = flightAt(flight, from + ((to - from) * k) / steps)
        if (k === 0) ctx.moveTo(p.x * scale, p.y * scale)
        else ctx.lineTo(p.x * scale, p.y * scale)
      }
      ctx.stroke()
    }
    ctx.strokeStyle = color
    ctx.globalAlpha = 0.35
    ctx.lineWidth = 1.5 * dpr
    path(flight.tThrow, flight.tCatch)
    ctx.globalAlpha = 1
    ctx.lineWidth = 3 * dpr
    path(Math.max(flight.tThrow, t - options.trailSec), t)
    const at = flightAt(flight, t)
    ctx.beginPath()
    ctx.arc(at.x * scale, at.y * scale, options.radius * dpr, 0, 2 * Math.PI)
    ctx.stroke()
  }
  // The hands as the pose model saw them, nearest in time.
  const pose = result.pose?.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a))
  if (layers.has('hands') && pose && Math.abs(pose.t - t) < 0.1) {
    ctx.strokeStyle = ctx.fillStyle = ink
    ctx.lineWidth = 2 * dpr
    ctx.font = `${12 * dpr}px sans-serif`
    for (const hand of ['left', 'right'] as const) {
      const at = pose[hand]
      if (!at) continue
      ctx.strokeRect(at.x * scale - 6 * dpr, at.y * scale - 6 * dpr, 12 * dpr, 12 * dpr)
      ctx.fillText(hand === 'left' ? 'L' : 'R', at.x * scale + 9 * dpr, at.y * scale + 4 * dpr)
    }
  }
}
