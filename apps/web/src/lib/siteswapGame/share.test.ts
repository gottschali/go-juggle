import { describe, expect, it } from 'vitest'
import { LEVELS } from './levels'
import { achievementTitle, describeLevel, shareText } from './share'

describe('shareText', () => {
  it('lists every level in words after the result', () => {
    const text = shareText({ kind: 'finished', hardcore: false }, LEVELS)
    expect(text).toContain(`all ${LEVELS.length} levels`)
    for (const level of LEVELS) expect(text).toContain(describeLevel(level))
    expect(text.endsWith('Can you beat that?')).toBe(true)
  })

  it('says how far a hardcore record got', () => {
    const achievement = { kind: 'hardcore-record', levels: 4 } as const
    expect(shareText(achievement, LEVELS)).toContain('4 levels in a row')
    expect(achievementTitle(achievement, LEVELS.length)).toContain('on hardcore')
  })
})
