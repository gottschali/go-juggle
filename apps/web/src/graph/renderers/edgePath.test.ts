import { describe, expect, it } from 'vitest'
import {
  canvasEdgeColor,
  canvasEdgeColors,
  curvePath,
  edgeColor,
  edgeColors,
  edgePath,
  NODE_RADIUS,
  selfLoopPath,
  straightPath,
} from './edgePath'

describe('edgePath geometry', () => {
  it('selfLoopPath produces a path above the node with a matching label position', () => {
    const p = selfLoopPath(100, 100)
    expect(p.d).toContain('M')
    expect(p.labelY).toBeLessThan(100 - NODE_RADIUS)
  })

  it('straightPath stops short of the target node by NODE_RADIUS + 3', () => {
    const p = straightPath(0, 0, 100, 0)
    expect(p.d).toBe(`M 0 0 L ${100 - (NODE_RADIUS + 3)} 0`)
  })

  it('curvePath bows away from the straight line when perpOffset != 0', () => {
    const straight = straightPath(0, 0, 100, 0)
    const curved = curvePath(0, 0, 100, 0, 30)
    expect(curved.d).not.toBe(straight.d)
    expect(curved.d).toContain('Q')
  })

  it('edgePath dispatches on isSelfLoop/perpOffset', () => {
    expect(edgePath(0, 0, 0, 0, 0, true).d).toBe(selfLoopPath(0, 0).d)
    expect(edgePath(0, 0, 100, 0, 0, false).d).toBe(straightPath(0, 0, 100, 0).d)
    expect(edgePath(0, 0, 100, 0, 30, false).d).toBe(curvePath(0, 0, 100, 0, 30).d)
  })
})

describe('edgeColors', () => {
  it('has a color per distinct throw color, in order, so a pair blends and a repeat does not', () => {
    expect(edgeColors([4, 2])).toEqual([edgeColor(4), edgeColor(2)])
    expect(edgeColors([4, 4])).toEqual([edgeColor(4)])
    expect(canvasEdgeColors([4, 2])).toEqual([canvasEdgeColor(4), canvasEdgeColor(2)])
  })
})
