import JSZip from 'jszip'
import { drawFrame } from './CanvasAnimator'
import type { Positions } from '../layouts/types'
import type { PatternWalk, StateGraphData } from '../../lib/siteswapStateGraph'

export interface RecordOpts {
  graph: StateGraphData
  positions: Positions
  walk: PatternWalk
  secondsPerThrow: number
  width: number
  height: number
  fps?: number
  /** Output pixel-density multiplier (e.g. 2 = double-resolution frames). Default 2. */
  scaleFactor?: number
  onProgress?: (frame: number, total: number) => void
}

/** Number of frames needed to cover a duration at a given fps (at least 1). */
export function computeFrameCount(totalDurationSeconds: number, fps: number): number {
  return Math.max(1, Math.ceil(totalDurationSeconds * fps))
}

/** Seconds elapsed at a given frame index and fps. */
export function frameTime(frameIndex: number, fps: number): number {
  return frameIndex / fps
}

/**
 * Deterministic, offline, frame-by-frame export: renders each frame at
 * exact t = n/fps (not real time), so alpha and sync are perfect. Returns a
 * zip Blob of PNG frames.
 */
export async function recordFrames(opts: RecordOpts): Promise<Blob> {
  const fps = opts.fps ?? 30
  const scaleFactor = opts.scaleFactor ?? 2
  const totalDuration = opts.walk.edgeIds.length * opts.secondsPerThrow
  const frameCount = computeFrameCount(totalDuration, fps)

  // Render at scaleFactor x pixel density: the canvas backing store is larger,
  // but everything is drawn using the same logical width/height (opts.width /
  // opts.height) so layout/fit-transform math is unaffected — only crispness
  // of the exported PNGs changes.
  const canvas = document.createElement('canvas')
  canvas.width = opts.width * scaleFactor
  canvas.height = opts.height * scaleFactor
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('2D canvas context unavailable')
  ctx.scale(scaleFactor, scaleFactor)

  const zip = new JSZip()
  for (let i = 0; i < frameCount; i++) {
    const t = frameTime(i, fps)
    drawFrame({
      ctx,
      graph: opts.graph,
      positions: opts.positions,
      walk: opts.walk,
      t,
      secondsPerThrow: opts.secondsPerThrow,
      width: opts.width,
      height: opts.height,
    })
    const dataUrl = canvas.toDataURL('image/png')
    const base64 = dataUrl.split(',')[1]
    zip.file(`frame_${String(i).padStart(5, '0')}.png`, base64, { base64: true })
    opts.onProgress?.(i + 1, frameCount)
  }

  return zip.generateAsync({ type: 'blob' })
}

/** Triggers a browser download of a Blob under the given filename. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
