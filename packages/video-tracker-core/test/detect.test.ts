import { describe, expect, it } from 'vitest'
import { cropImage, medianBackground, movingRegion, type Image } from '../src'

const WIDTH = 200
const HEIGHT = 300

/** A grey picture with white squares, ten pixels a side, at the given corners. */
function picture(squares: [number, number][]): Image {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4).fill(90)
  for (const [x, y] of squares) {
    for (let dy = 0; dy < 10; dy++) {
      for (let dx = 0; dx < 10; dx++)
        data.fill(255, ((y + dy) * WIDTH + x + dx) * 4, ((y + dy) * WIDTH + x + dx) * 4 + 3)
    }
  }
  return { width: WIDTH, height: HEIGHT, data }
}

describe('movingRegion', () => {
  // Something moving between x 80 to 120 and y 150 to 200, in a different place in every frame.
  const samples = Array.from({ length: 15 }, (_, k) =>
    picture([
      [80 + ((k * 7) % 31), 150 + ((k * 11) % 41)],
      [80 + ((k * 13) % 31), 150 + ((k * 5) % 41)],
    ]),
  )
  const background = medianBackground(samples)

  it('holds what moves, with room above and beside it', () => {
    const region = movingRegion(samples, background)!
    expect(region.x).toBeLessThanOrEqual(75)
    expect(region.x + region.width).toBeGreaterThanOrEqual(125)
    // More room above than below: throws go higher than a few frames show.
    expect(region.y).toBeLessThanOrEqual(130)
    expect(region.y + region.height).toBeGreaterThanOrEqual(200)
    expect(region.width * region.height).toBeLessThan(0.3 * WIDTH * HEIGHT)
  })

  it('is not thrown off by a pixel that flickers in a corner', () => {
    const flicker = samples.map((sample, k) => {
      const data = new Uint8ClampedArray(sample.data)
      if (k === 3) data.fill(255, 0, 3)
      return { ...sample, data }
    })
    expect(movingRegion(flicker, background)).toEqual(movingRegion(samples, background))
  })

  it('is undefined when nothing moves', () => {
    expect(movingRegion([background, background], background)).toBeUndefined()
  })

  it('crops a picture to the region', () => {
    const region = { x: 80, y: 150, width: 20, height: 10 }
    const crop = cropImage(samples[0], region)
    expect(crop.width).toBe(20)
    expect(crop.data.length).toBe(20 * 10 * 4)
    expect(crop.data[0]).toBe(samples[0].data[(150 * WIDTH + 80) * 4])
  })
})
