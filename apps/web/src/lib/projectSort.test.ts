import { describe, expect, it } from 'vitest'
import type { Project } from '../api/types'
import { sortProjects } from './projectSort'

const project = (name: string, total: number, relative: number, createdAt: string): Project =>
  ({
    id: name,
    name,
    goals: [],
    totalCompletion: total,
    relativeCompletion: relative,
    completed: total === 1,
    createdAt,
    updatedAt: createdAt,
  }) as unknown as Project

const a = project('b-half', 0.5, 0.6, '2026-01-02')
const b = project('a-done', 1, 1, '2026-01-01')
const c = project('c-half-further', 0.5, 0.9, '2026-01-03')
const names = (ps: Project[]) => ps.map((p) => p.name)

describe('sortProjects', () => {
  it('orders by completion, then by progress on open goals', () => {
    expect(names(sortProjects([a, b, c], 'completion'))).toEqual(['a-done', 'c-half-further', 'b-half'])
  })

  it('moves finished projects last, keeping the rest in order', () => {
    expect(names(sortProjects([b, a, c], 'progress'))).toEqual(['b-half', 'c-half-further', 'a-done'])
  })

  it('orders by name and by creation', () => {
    expect(names(sortProjects([a, b, c], 'name'))).toEqual(['a-done', 'b-half', 'c-half-further'])
    expect(names(sortProjects([a, b, c], 'newest'))).toEqual(['c-half-further', 'b-half', 'a-done'])
  })
})
