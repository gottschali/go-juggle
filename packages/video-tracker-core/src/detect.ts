import type { Detection, DetectionFrame } from './types'

// Finds ball candidates in one frame. Pure functions over RGBA pixels, so
// the same code runs in a browser worker on a canvas' ImageData and in a
// test on frames decoded by ffmpeg.
//
// The paper segments by colour and Mixture of Gaussians background
// subtraction. With a fixed camera and a recorded clip there is a simpler
// and steadier background: the per pixel median over frames spread across
// the clip. Balls never stay anywhere, so the median has none in it.

/** RGBA pixels, row by row: the layout of a canvas' ImageData. */
export interface Image {
  width: number
  height: number
  data: Uint8ClampedArray | Uint8Array
}

/** A colour as [red, green, blue], 0 to 255. */
export type Rgb = [number, number, number]

export interface DetectorOptions {
  /** The scene without balls (see medianBackground). */
  background: Image
  /** How far a pixel must differ from the background to count as moving, 0 to 255. */
  motionThreshold?: number
  /** The balls' colour. Undefined: anything that moves and has a ball's size. */
  color?: Rgb
  /** How far from that colour a ball's pixels may be (distance in RGB). */
  colorTolerance?: number
  /** Blob radius limits, pixels. */
  minRadius?: number
  maxRadius?: number
}

/** A ball candidate with what the detector knows about it. */
export interface Blob extends Detection {
  r: number
  color: Rgb
}

/** The per pixel median of several frames: the scene with everything that moves removed. */
export function medianBackground(frames: Image[]): Image {
  const { width, height } = frames[0]
  const data = new Uint8ClampedArray(width * height * 4)
  const values = new Uint8Array(frames.length)
  const mid = frames.length >> 1
  for (let i = 0; i < data.length; i++) {
    if (i % 4 === 3) {
      data[i] = 255
      continue
    }
    for (let k = 0; k < frames.length; k++) values[k] = frames[k].data[i]
    values.sort()
    data[i] = values[mid]
  }
  return { width, height, data }
}

/**
 * The ball candidates of one frame: connected groups of pixels that differ
 * from the background (and match the ball colour, when one is given), of a
 * ball's size and roughly round. The centre is the centroid of the group,
 * so it is finer than a pixel.
 */
export function detectBalls(image: Image, options: DetectorOptions): Blob[] {
  const {
    background,
    motionThreshold = 40,
    color,
    colorTolerance = 70,
    minRadius = 2,
    maxRadius = 40,
  } = options
  const { width, height, data } = image
  const bg = background.data
  const mask = new Uint8Array(width * height)
  const tol2 = colorTolerance * colorTolerance
  for (let p = 0, i = 0; p < mask.length; p++, i += 4) {
    const r = data[i]
    const g = data[i + 1]
    const b = data[i + 2]
    const moved = Math.max(Math.abs(r - bg[i]), Math.abs(g - bg[i + 1]), Math.abs(b - bg[i + 2]))
    if (moved < motionThreshold) continue
    if (color) {
      const d2 = (r - color[0]) ** 2 + (g - color[1]) ** 2 + (b - color[2]) ** 2
      if (d2 > tol2) continue
    }
    mask[p] = 1
  }

  const blobs: Blob[] = []
  const stack: number[] = []
  const minArea = Math.PI * minRadius * minRadius
  // A fast ball smears along its path, so it may cover more than a disc.
  const maxArea = Math.PI * maxRadius * maxRadius * 2
  for (let start = 0; start < mask.length; start++) {
    if (mask[start] !== 1) continue
    let area = 0
    let sumX = 0
    let sumY = 0
    let sumR = 0
    let sumG = 0
    let sumB = 0
    let minX = width
    let maxX = 0
    let minY = height
    let maxY = 0
    stack.push(start)
    mask[start] = 2
    while (stack.length > 0) {
      const p = stack.pop()!
      const x = p % width
      const y = (p - x) / width
      area++
      sumX += x
      sumY += y
      sumR += data[p * 4]
      sumG += data[p * 4 + 1]
      sumB += data[p * 4 + 2]
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
      if (x > 0 && mask[p - 1] === 1) {
        mask[p - 1] = 2
        stack.push(p - 1)
      }
      if (x + 1 < width && mask[p + 1] === 1) {
        mask[p + 1] = 2
        stack.push(p + 1)
      }
      if (y > 0 && mask[p - width] === 1) {
        mask[p - width] = 2
        stack.push(p - width)
      }
      if (y + 1 < height && mask[p + width] === 1) {
        mask[p + width] = 2
        stack.push(p + width)
      }
    }
    if (area < minArea || area > maxArea) continue
    const w = maxX - minX + 1
    const h = maxY - minY + 1
    // Round, give or take motion blur: not a limb's edge or a long streak.
    if (w > 3.5 * h || h > 3.5 * w) continue
    if (area < 0.45 * w * h) continue
    blobs.push({
      x: sumX / area + 0.5,
      y: sumY / area + 0.5,
      r: Math.sqrt(area / Math.PI),
      color: [sumR / area, sumG / area, sumB / area],
    })
  }
  return blobs
}

/**
 * Drops the candidates whose colour is not the balls'. Applied once the
 * colour is known (see ballColor), it removes most of what else moves in
 * the picture: hands, sleeves, whatever a moving leg uncovers.
 */
export function keepColor(frames: DetectionFrame[], color: Rgb, tolerance = 60): DetectionFrame[] {
  const near = (c: Rgb | undefined) =>
    !c || Math.hypot(c[0] - color[0], c[1] - color[1], c[2] - color[2]) <= tolerance
  return frames.map((f) => ({ t: f.t, detections: f.detections.filter((d) => near(d.color)) }))
}
