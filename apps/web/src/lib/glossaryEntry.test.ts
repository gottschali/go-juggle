import { describe, expect, it } from 'vitest'
import { checkGlossary, parseGlossaryEntry } from './glossaryEntry'

const entry = (frontMatter: string, body = '') => `---\n${frontMatter}\n---\n${body}`

describe('parseGlossaryEntry', () => {
  it('reads the front matter and the article', () => {
    expect(
      parseGlossaryEntry(
        'state-graph',
        entry('title: State graph\naliases: [a, b c]\nshort: S.', '\nMore.\n'),
      ),
    ).toEqual({
      id: 'state-graph',
      title: 'State graph',
      aliases: ['a', 'b c'],
      short: 'S.',
      hasMore: true,
      body: 'More.',
    })
  })

  it('needs no aliases or article', () => {
    expect(parseGlossaryEntry('prime', entry('title: Prime\nshort: S.'))).toMatchObject({
      aliases: [],
      hasMore: false,
    })
  })

  it.each([
    ['Prime', entry('title: Prime\nshort: S.'), 'file name'],
    ['prime', 'title: Prime', 'front matter'],
    ['prime', entry('title: Prime'), '"short" is missing'],
    ['prime', entry('title: Prime\nshort: S.\nsee: x'), 'unknown key "see"'],
    ['prime', entry('title: Prime\nshort: $x$'), 'plain text'],
    ['prime', entry('title: Prime\naliases: a, b\nshort: S.'), 'list in brackets'],
  ])('rejects %s with %#', (id, source, message) => {
    expect(() => parseGlossaryEntry(id, source)).toThrow(message)
  })
})

describe('checkGlossary', () => {
  const term = (id: string, title: string, aliases: string[] = []) => ({
    id,
    title,
    aliases,
    short: 'S.',
    hasMore: false,
  })

  it('rejects a word naming two terms', () => {
    expect(() => checkGlossary([term('a', 'Orbit'), term('b', 'B', ['orbit'])])).toThrow(
      '"orbit" names both a and b',
    )
  })

  it('accepts distinct words', () => {
    expect(() => checkGlossary([term('a', 'A'), term('b', 'B', ['bs'])])).not.toThrow()
  })
})
