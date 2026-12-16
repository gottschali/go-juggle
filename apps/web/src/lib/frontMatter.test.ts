import { describe, expect, it } from 'vitest'
import { parseFrontMatter, parseList } from './frontMatter'

describe('parseFrontMatter', () => {
  it('reads the fields and leaves the body', () => {
    const { fields, body } = parseFrontMatter('---\ntitle: A: b \n\nshort: S.\n---\n# Body\n', [
      'title',
      'short',
    ])
    expect(Object.fromEntries(fields)).toEqual({ title: 'A: b', short: 'S.' })
    expect(body).toBe('# Body\n')
  })

  it('reads Windows line endings', () => {
    const { fields, body } = parseFrontMatter('---\r\nicon: GoalIcon\r\n---\r\nText', ['icon'])
    expect(fields.get('shared.icon')).toBe('GoalIcon')
    expect(body).toBe('Text')
  })

  it('allows an empty value, for the caller to judge', () => {
    expect(parseFrontMatter('---\nicon:\n---\n', ['icon']).fields.get('shared.icon')).toBe('')
  })

  it.each([
    ['# No front matter', 'front matter'],
    ['---\nicon: A\n', 'front matter'],
    ['---\njust words\n---\n', 'is not "key: value"'],
    ['---\nsee: x\n---\n', 'unknown key "see" (allowed: icon, summary)'],
    ['---\nicon: A\nicon: B\n---\n', '"icon" is given twice'],
  ])('rejects %j', (source, message) => {
    expect(() => parseFrontMatter(source, ['icon', 'summary'])).toThrow(message)
  })
})

describe('parseList', () => {
  it('reads the trimmed entries, and none from []', () => {
    expect(parseList('shared.tags', '[a,  b c ]')).toEqual(['a', 'b c'])
    expect(parseList('shared.tags', '[ ]')).toEqual([])
  })

  it('keeps a comma inside parentheses or brackets in its entry', () => {
    expect(parseList('shared.related', '[app:info?pattern=(4,2x)(2x,4), ([44],2), /help]')).toEqual(
      ['app:info?pattern=(4,2x)(2x,4)', '([44],2)', '/help'],
    )
  })

  it.each([
    ['a, b', 'list in brackets'],
    ['[a, , b]', '"tags" has an empty entry'],
  ])('rejects %j', (value, message) => {
    expect(() => parseList('shared.tags', value)).toThrow(message)
  })
})
