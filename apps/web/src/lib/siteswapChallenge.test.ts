import { describe, expect, it } from 'vitest'
import type { Goal, TrickList } from '../api/types'
import { PLZ_CHALLENGE, plzChallengeEntry } from './plzChallenge'
import type { PlzEntry } from './plzData'
import {
  challengeGoalKey,
  challengeGoalText,
  challengeStats,
  challengeStatuses,
  findChallenge,
  goalsByKey,
  legacyChallengeGoals,
} from './siteswapChallenge'

const plz = (code: string, siteswap: string, town = 'Town'): PlzEntry => ({
  plz: code,
  siteswap,
  balls: 2,
  town,
  canton: 'XX',
  lat: null,
  lon: null,
})

// 4112 and 1124 are rotations of each other; 5300 stands alone.
const entries = [plz('4112', '4112'), plz('1124', '4112'), plz('5300', '5300')].map(
  plzChallengeEntry,
)

const customGoal = (description: string, achieved: boolean): Goal =>
  ({
    id: description + achieved,
    trick: { name: null, siteswap: '0000' },
    description,
    metric: null,
    stat: null,
    comparator: null,
    target: null,
    achieved,
  }) as unknown as Goal

// A goal from before challenges used custom goals: a qualify on the trick for the postal code.
const catchGoal = (siteswap: string, achieved: boolean, achievedAt: string | null = null): Goal =>
  ({
    id: siteswap + achieved,
    trick: { name: null, siteswap },
    description: null,
    metric: 'catches',
    stat: 'best',
    comparator: 'gte',
    target: 4,
    achieved,
    achievedAt,
  }) as unknown as Goal

describe('challengeStatuses', () => {
  it('marks the rotations of an achieved entry as partly done', () => {
    const statuses = challengeStatuses(entries, new Set(['4112']))
    expect(Object.fromEntries(statuses)).toEqual({
      '4112': 'done',
      '1124': 'partial',
      '5300': 'open',
    })
  })

  it('leaves everything open with nothing achieved', () => {
    expect([...challengeStatuses(entries, new Set()).values()]).toEqual(['open', 'open', 'open'])
  })
})

describe('challengeStats', () => {
  it('counts done and partly done entries, and both shares', () => {
    const stats = challengeStats(entries, challengeStatuses(entries, new Set(['4112'])))
    expect(stats).toEqual({ total: 3, done: 1, partial: 1, percentDone: 33, percentAny: 67 })
  })

  it('handles an empty dataset without dividing by zero', () => {
    expect(challengeStats([], new Map())).toEqual({
      total: 0,
      done: 0,
      partial: 0,
      percentDone: 0,
      percentAny: 0,
    })
  })
})

describe('goal texts', () => {
  it('name the key and the place, and give the key back', () => {
    const text = challengeGoalText(
      PLZ_CHALLENGE,
      plzChallengeEntry(plz('1663', '6631', 'Gruyères')),
    )
    expect(text).toBe('PLZ Challenge 1663: Gruyères')
    expect(challengeGoalKey(PLZ_CHALLENGE, customGoal(text, false))).toBe('1663')
  })

  it("ignore another challenge's goals and the user's own", () => {
    expect(
      challengeGoalKey(PLZ_CHALLENGE, customGoal('Mountain Challenge 1115: Bachtel', false)),
    ).toBeUndefined()
    expect(
      challengeGoalKey(PLZ_CHALLENGE, customGoal('Juggle it blindfolded', false)),
    ).toBeUndefined()
  })

  it('key a catch goal from before by its trick', () => {
    expect(challengeGoalKey(PLZ_CHALLENGE, catchGoal('5300', true))).toBe('5300')
  })
})

describe('the challenge list', () => {
  const list = {
    name: 'PLZ Challenge',
    owned: true,
    goals: [
      customGoal('PLZ Challenge 4112: Town', false),
      customGoal('PLZ Challenge 4112: Town', true),
      customGoal('PLZ Challenge 5300: Town', false),
      catchGoal('1124', false, null),
    ],
  } as unknown as TrickList

  it('is found by name among the lists the user owns', () => {
    expect(findChallenge(PLZ_CHALLENGE, [{ name: 'Other', owned: true } as TrickList, list])).toBe(
      list,
    )
    expect(findChallenge(PLZ_CHALLENGE, [])).toBeUndefined()
    // Someone else's list of the same name is not the user's challenge.
    expect(
      findChallenge(PLZ_CHALLENGE, [{ name: 'PLZ Challenge', owned: false } as TrickList]),
    ).toBeUndefined()
  })

  it('maps goals by key, preferring an achieved one', () => {
    const byKey = goalsByKey(PLZ_CHALLENGE, list)
    expect(byKey.get('4112')?.achieved).toBe(true)
    expect(byKey.get('5300')?.achieved).toBe(false)
    expect(byKey.get('1124')?.metric).toBe('catches')
  })

  it('picks out the catch goals left to switch', () => {
    expect(legacyChallengeGoals(list).map((g) => g.trick.siteswap)).toEqual(['1124'])
  })
})
