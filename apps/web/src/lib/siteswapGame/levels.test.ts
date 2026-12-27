import { expect, it } from 'vitest'
import { LEVELS } from './levels'

// The server awards the Pro Gamer and Numbers Gamer badges by level number.
it('agrees with internal/service/badges.go', () => {
  expect(LEVELS.length).toBe(15)
  expect(LEVELS.find((level) => level.props >= 9)?.number).toBe(13)
})
