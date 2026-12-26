import {
  FACE_EVERY_SEC,
  MOTION_FPS,
  MOTION_WIDTH,
  motionFrame,
  toGray,
  type MotionFrame,
  type PoseFrame,
} from '@gojuggle/video-tracker-core'
import type { PoseRunner } from './poseRunner'

/** A part of the picture: fractions of its width and height, from its top left. */
export interface PictureRegion {
  x: number
  y: number
  width: number
  height: number
}

/** Draws a frame onto a canvas, `w` by `h`. */
export type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number) => void

/** How wide the picture the pose model gets is, pixels: the head of a juggler far away still shows. */
export const POSE_WIDTH = 432

/** Whether a frame at `t` is one to read, with the last one read at `last`: ten a second are. */
export const isDue = (t: number, last: number) => t - last >= 1 / MOTION_FPS - 0.005

interface Surface {
  canvas: HTMLCanvasElement
  ctx: CanvasRenderingContext2D
  width: number
  height: number
}

/** A canvas for a video's frames, `width` wide or as wide as they are. */
export function canvasFor(video: { width: number; height: number }, width: number): Surface {
  const canvas = document.createElement('canvas')
  canvas.width = Math.min(width, video.width)
  canvas.height = Math.round((video.height * canvas.width) / video.width)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('No 2D canvas available')
  return { canvas, ctx, width: canvas.width, height: canvas.height }
}

/** Draws a frame, black outside the region. */
function paint({ ctx, width, height }: Surface, draw: Draw, region?: PictureRegion) {
  if (!region) return draw(ctx, width, height)
  ctx.clearRect(0, 0, width, height)
  ctx.save()
  ctx.beginPath()
  ctx.rect(region.x * width, region.y * height, region.width * width, region.height * height)
  ctx.clip()
  draw(ctx, width, height)
  ctx.restore()
}

/**
 * Reads what the runs are found in out of a video's frames, given in
 * order: the movement from each to the next, and once a second where the
 * head is.
 */
export class MotionReader {
  readonly frames: MotionFrame[] = []
  /** The pose model. Until it is there only the movement is read. */
  runner?: PoseRunner
  private readonly small: Surface
  private readonly large: Surface
  private before?: Uint8Array
  private spare?: Uint8Array
  private lastPoseAt = -Infinity
  private posing = false

  constructor(video: { width: number; height: number }, runner?: PoseRunner) {
    this.runner = runner
    this.small = canvasFor(video, MOTION_WIDTH)
    this.large = canvasFor(video, POSE_WIDTH)
  }

  /** The size of the picture the movement is in, pixels. */
  get size() {
    return { width: this.small.width, height: this.small.height }
  }

  /**
   * Takes a frame in: it is drawn before this returns. Resolves once the
   * pose model has it too, when it is one for the model. A frame given
   * before that is not one: the model is behind, and a later one will do.
   */
  async take(t: number, draw: Draw, region?: PictureRegion): Promise<void> {
    const { small, large } = this
    paint(small, draw, region)
    const pixels = small.ctx.getImageData(0, 0, small.width, small.height).data
    const after = toGray(pixels, this.spare)
    if (this.before) {
      this.frames.push(motionFrame(this.before, after, small.width, small.height, t))
    }
    this.spare = this.before
    this.before = after
    if (!this.runner || this.posing || t - this.lastPoseAt < FACE_EVERY_SEC) return
    this.lastPoseAt = t
    paint(large, draw, region)
    this.posing = true
    try {
      await this.runner.push(large.canvas, large.canvas, t, large.width, large.height)
    } finally {
      this.posing = false
    }
  }

  /** The faces found so far, in pixels of the picture the movement is in. */
  get faces(): PoseFrame[] {
    const scale = this.small.width / this.large.width
    return (this.runner?.frames ?? []).map(({ t, face }) =>
      face ? { t, face: { x: face.x * scale, y: face.y * scale, r: face.r * scale } } : { t },
    )
  }
}
