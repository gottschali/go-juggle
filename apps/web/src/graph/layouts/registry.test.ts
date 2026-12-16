import { describe, expect, it } from 'vitest'
import { getLayout, LAYOUT_OPTIONS } from './registry'

describe('layout registry', () => {
  it('maps ids to layouts of the right kind', () => {
    expect(getLayout('stateGraph.force').kind).toBe('simulation')
    expect(getLayout('shared.circle').kind).toBe('static')
    expect(getLayout('stateGraph.concentric').kind).toBe('static')
  })

  it('lists force/circle/concentric options in order', () => {
    expect(LAYOUT_OPTIONS.map((o) => o.value)).toEqual(['force', 'circle', 'concentric'])
  })
})
