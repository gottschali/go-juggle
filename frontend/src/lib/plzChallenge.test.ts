import { describe, expect, it } from 'vitest'
import type { Goal, Project } from '../api/types'
import { challengeStats, findChallenge, goalsByNotation, plzGoalTarget, plzStatuses } from './plzChallenge'
import type { PlzEntry } from './plzData'

const entry = (plz: string, siteswap: string, balls = 2): PlzEntry => ({
  plz,
  siteswap,
  balls,
  town: 'Town',
  canton: 'XX',
  lat: null,
  lon: null,
})

// 4112 and 1124 are rotations of each other; 5300 stands alone.
const entries = [entry('4112', '4112'), entry('1124', '4112'), entry('5300', '5300')]

const goal = (siteswap: string, achieved: boolean): Goal =>
  ({ id: siteswap + achieved, trick: { name: null, siteswap }, achieved }) as unknown as Goal

describe('plzStatuses', () => {
  it('marks the rotations of an achieved postal code as partly done', () => {
    const statuses = plzStatuses(entries, new Set(['4112']))
    expect(Object.fromEntries(statuses)).toEqual({ '4112': 'done', '1124': 'partial', '5300': 'open' })
  })

  it('leaves everything open with nothing achieved', () => {
    expect([...plzStatuses(entries, new Set()).values()]).toEqual(['open', 'open', 'open'])
  })
})

describe('challengeStats', () => {
  it('counts done and partly done entries, and both shares', () => {
    const stats = challengeStats(entries, plzStatuses(entries, new Set(['4112'])))
    expect(stats).toEqual({ total: 3, done: 1, partial: 1, percentDone: 33, percentAny: 67 })
  })

  it('handles an empty dataset without dividing by zero', () => {
    expect(challengeStats([], new Map())).toEqual({ total: 0, done: 0, partial: 0, percentDone: 0, percentAny: 0 })
  })
})

describe('the challenge project', () => {
  const project = {
    name: 'PLZ Challenge',
    goals: [goal('4112', false), goal('4112', true), goal('5300', false)],
  } as unknown as Project

  it('is found by name', () => {
    expect(findChallenge([{ name: 'Other' } as Project, project])).toBe(project)
    expect(findChallenge([])).toBeUndefined()
  })

  it('maps goals by siteswap, preferring an achieved one', () => {
    const byNotation = goalsByNotation(project)
    expect(byNotation.get('4112')?.achieved).toBe(true)
    expect(byNotation.get('5300')?.achieved).toBe(false)
  })

  it('asks for a qualify', () => {
    expect(plzGoalTarget(entry('4413', '4413', 3))).toBe(6)
  })
})
