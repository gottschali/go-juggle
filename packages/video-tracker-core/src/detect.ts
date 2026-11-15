import type { Detection } from './types'

// Finds ball candidates in one frame. Pure functions over RGBA pixels, so
// the same code runs in a browser on a canvas' ImageData and in a test on
// frames decoded by ffmpeg.
//
// The paper segments by colour and Mixture of Gaussians background
// subtraction. With a fixed camera and a recorded clip there is a simpler
// and steadier background: the per pixel median over frames spread across
// the clip. Balls never stay anywhere, so the median has none in it.
//
// Detection is split in two so that a clip's frames need decoding only
// once. movingPixels keeps what differs from the background, which is a
// few percent of a frame; findBlobs groups those into candidates, and can
// be run again on the same pixels once the balls' colour is known.

/** RGBA pixels, row by row: the layout of a canvas' ImageData. */
export interface Image {
  width: number
  height: number
  data: Uint8ClampedArray | Uint8Array
}

/** A colour as [red, green, blue], 0 to 255. */
export type Rgb = [number, number, number]

/** The pixels of a frame that differ from the background, and their colours. */
export interface Moving {
  width: number
  height: number
  /** Positions in the frame, y * width + x, ascending. */
  index: Uint32Array
  /** Their colours, three bytes each. */
  rgb: Uint8Array
}

export interface BlobOptions {
  /** The balls' colour. Undefined: anything that moves and has a ball's size. */
  color?: Rgb
  /**
   * How far from that colour a ball's pixels may be, as a distance between
   * chromaticities (each channel's share of the brightness, 0 to 1).
   */
  chromaTolerance?: number
  /** And how much darker or brighter, as factors of the colour's brightness. */
  brightnessRange?: [number, number]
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

// Where the moving pixels of the frame being looked at are, before it is
// known how many there are. Kept between calls: a frame-sized buffer
// allocated for every frame costs more than the comparison itself.
let found = new Uint32Array(0)

/** The pixels of a frame that differ from the background by more than the threshold, 0 to 255. */
export function movingPixels(image: Image, background: Image, threshold = 40): Moving {
  const { width, height, data } = image
  const bg = background.data
  const count = width * height
  if (found.length < count) found = new Uint32Array(count)
  let n = 0
  for (let p = 0, i = 0; p < count; p++, i += 4) {
    // Nearly every pixel is the background's: the three differences are
    // tested one after the other, and most pixels are done after three
    // subtractions.
    const r = data[i] - bg[i]
    const g = data[i + 1] - bg[i + 1]
    const b = data[i + 2] - bg[i + 2]
    if (
      r >= threshold ||
      -r >= threshold ||
      g >= threshold ||
      -g >= threshold ||
      b >= threshold ||
      -b >= threshold
    ) {
      found[n++] = p
    }
  }
  const index = found.slice(0, n)
  const rgb = new Uint8Array(n * 3)
  for (let k = 0; k < n; k++) {
    const i = index[k] * 4
    rgb[k * 3] = data[i]
    rgb[k * 3 + 1] = data[i + 1]
    rgb[k * 3 + 2] = data[i + 2]
  }
  return { width, height, index, rgb }
}

/** A rectangle of a frame, pixels. */
export interface Region {
  x: number
  y: number
  width: number
  height: number
}

/** The part of a picture inside a region. */
export function cropImage(image: Image, region: Region): Image {
  const data = new Uint8ClampedArray(region.width * region.height * 4)
  for (let row = 0; row < region.height; row++) {
    const from = ((region.y + row) * image.width + region.x) * 4
    data.set(image.data.subarray(from, from + region.width * 4), row * region.width * 4)
  }
  return { width: region.width, height: region.height, data }
}

/**
 * The part of the picture the juggling happens in, from frames spread over
 * the clip and the background made of them: the rectangle that holds what
 * moves, with room around it. Only that part needs looking at in every
 * frame, which is most of what a frame costs.
 *
 * A few frames do not show the highest point of the highest throw, nor the
 * widest catch, so the rectangle is widened by a quarter of its width on
 * each side and half its height at the top. The odd pixel that flickers far
 * from the juggler is left out by ignoring a two hundredth of what moves at
 * each edge. Undefined when nothing moves, or when so much of the picture
 * does that cropping would gain little.
 */
export function movingRegion(samples: Image[], background: Image): Region | undefined {
  const { width, height } = background
  const columns = new Uint32Array(width)
  const rows = new Uint32Array(height)
  let total = 0
  for (const sample of samples) {
    const { index } = movingPixels(sample, background)
    for (let k = 0; k < index.length; k++) {
      const x = index[k] % width
      columns[x]++
      rows[(index[k] - x) / width]++
    }
    total += index.length
  }
  if (total === 0) return undefined
  /** Where all but a two hundredth of the counts at either end lie. */
  const span = (counts: Uint32Array): [number, number] => {
    const skip = total / 200
    let lo = 0
    for (let sum = counts[0]; sum <= skip; sum += counts[++lo]);
    let hi = counts.length - 1
    for (let sum = counts[hi]; sum <= skip; sum += counts[--hi]);
    return [lo, hi]
  }
  const [left, right] = span(columns)
  const [top, bottom] = span(rows)
  const w = right - left + 1
  const h = bottom - top + 1
  const x0 = Math.max(0, Math.floor(left - 0.25 * w))
  const x1 = Math.min(width, Math.ceil(right + 1 + 0.25 * w))
  const y0 = Math.max(0, Math.floor(top - 0.5 * h))
  const y1 = Math.min(height, Math.ceil(bottom + 1 + 0.15 * h))
  if ((x1 - x0) * (y1 - y0) > 0.85 * width * height) return undefined
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
}

// Which moving pixel sits at each position of the frame, plus one; zero
// where there is none. Kept between calls and wiped after each, since
// clearing a frame-sized buffer per frame costs more than the search.
let slots = new Int32Array(0)

/**
 * The ball candidates among a frame's moving pixels: connected groups of a
 * ball's size, roughly round. With a colour, only pixels of that colour
 * count, which is what separates a ball from the hand that holds it: both
 * move, and without the colour they are one blob too large to be a ball.
 * The centre is the centroid of the group, so it is finer than a pixel.
 */
export function findBlobs(moving: Moving, options: BlobOptions = {}): Blob[] {
  const {
    color,
    chromaTolerance = 0.07,
    brightnessRange = [0.45, 2],
    minRadius = 2,
    maxRadius = 40,
  } = options
  const { width, height, index, rgb } = moving
  if (slots.length < width * height) slots = new Int32Array(width * height)
  // Colours are compared by chromaticity, with brightness only loosely:
  // a ball is the same hue in sun and shade, while skin, which is as near
  // to a red ball in plain RGB as the ball's own shaded side, is not.
  const sum = color ? color[0] + color[1] + color[2] || 1 : 1
  const cr = color ? color[0] / sum : 0
  const cg = color ? color[1] / sum : 0
  const tol2 = chromaTolerance * chromaTolerance
  for (let k = 0; k < index.length; k++) {
    if (color) {
      const r = rgb[k * 3]
      const g = rgb[k * 3 + 1]
      const total = r + g + rgb[k * 3 + 2] || 1
      if (total < brightnessRange[0] * sum || total > brightnessRange[1] * sum) continue
      if ((r / total - cr) ** 2 + (g / total - cg) ** 2 > tol2) continue
    }
    slots[index[k]] = k + 1
  }

  const blobs: Blob[] = []
  const stack: number[] = []
  const minArea = Math.PI * minRadius * minRadius
  // A fast ball smears along its path, so it may cover more than a disc.
  const maxArea = Math.PI * maxRadius * maxRadius * 2
  const take = (p: number) => {
    stack.push(p)
    slots[p] = -slots[p]
  }
  for (let k = 0; k < index.length; k++) {
    if (slots[index[k]] <= 0) continue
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
    take(index[k])
    while (stack.length > 0) {
      const p = stack.pop()!
      const c = (-slots[p] - 1) * 3
      const x = p % width
      const y = (p - x) / width
      area++
      sumX += x
      sumY += y
      sumR += rgb[c]
      sumG += rgb[c + 1]
      sumB += rgb[c + 2]
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
      if (x > 0 && slots[p - 1] > 0) take(p - 1)
      if (x + 1 < width && slots[p + 1] > 0) take(p + 1)
      if (y > 0 && slots[p - width] > 0) take(p - width)
      if (y + 1 < height && slots[p + width] > 0) take(p + width)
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
  for (let k = 0; k < index.length; k++) slots[index[k]] = 0
  return blobs
}
