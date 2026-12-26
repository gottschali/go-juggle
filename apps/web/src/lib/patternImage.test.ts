import { describe, expect, it } from 'vitest'
import { patternImageSize, patternImageSvg } from './patternImage'
import { buildPreview, vanillaInput } from './buildPreview'
import { orbitPaths } from './patternPreview'

const model = (heights: number[]) => buildPreview(vanillaInput(heights))!

describe('patternImageSvg', () => {
  it('draws every ball, both hands and one path per orbit', () => {
    // 531 has two orbits (the 5s and 1s, the 3s) and three balls.
    const svg = patternImageSvg(model([5, 3, 1]))
    expect(svg.match(/<circle/g)).toHaveLength(3)
    expect(svg.match(/<line/g)).toHaveLength(2)
    expect(svg.match(/<path/g)).toHaveLength(orbitPaths(model([5, 3, 1])).length)
    expect(svg).not.toContain('<text')
  })

  it('writes its colors as literals, which an image outside the page can resolve', () => {
    expect(patternImageSvg(model([3]), { label: '3' })).not.toContain('var(')
  })

  it('sets the notation and name under the pattern, escaped', () => {
    const svg = patternImageSvg(model([4, 4, 1]), { label: '441', sublabel: 'Ali & <Bo>' })
    expect(svg).toContain('>441</text>')
    expect(svg).toContain('Ali &amp; &lt;Bo&gt;')
  })

  it('grows to fit the text', () => {
    const bare = patternImageSize({})
    const labelled = patternImageSize({ label: '3', sublabel: 'Cascade' })
    expect(bare.width).toBe(bare.height)
    expect(labelled.height).toBeGreaterThan(bare.height)
    const svg = patternImageSvg(model([3]), { label: '3', sublabel: 'Cascade' })
    expect(svg).toContain(`height="${labelled.height}"`)
  })
})

describe('orbitPaths', () => {
  it('closes each orbit over the loop', () => {
    for (const path of orbitPaths(model([5, 3, 1]))) {
      const [x0, y0] = path[0]
      const [x1, y1] = path[path.length - 1]
      expect(Math.hypot(x1 - x0, y1 - y0)).toBeLessThan(0.5)
    }
  })
})
