import { describe, expect, it } from 'vitest'
import { parseHelpArticle, plainText } from './helpArticle'

const article = (frontMatter: string, body: string) => `---\n${frontMatter}\n---\n\n${body}`

describe('parseHelpArticle', () => {
  it('reads the icon, the title and the body below it', () => {
    expect(
      parseHelpArticle(
        'goals',
        article('icon: GoalIcon', '# Goals\n\nA goal is what you aim for.\n\n## Kinds\n'),
      ),
    ).toEqual({
      topic: 'goals',
      title: 'Goals',
      icon: 'GoalIcon',
      summary: 'A goal is what you aim for.',
      body: 'A goal is what you aim for.\n\n## Kinds',
    })
  })

  it('takes the summary over the first paragraph', () => {
    expect(
      parseHelpArticle('plans', article('icon: PlanIcon\nsummary: Plans.', '# Plans\n\nOther.'))
        .summary,
    ).toBe('Plans.')
  })

  it('makes the first paragraph plain text', () => {
    expect(
      parseHelpArticle(
        'goals',
        article('icon: GoalIcon', '# Goals\n\nSet them on a [list](/help/lists)\nitem, **here**.'),
      ).summary,
    ).toBe('Set them on a list item, here.')
  })

  it.each([
    ['Goals', article('icon: GoalIcon', '# Goals\n\nText.'), 'file name'],
    ['goals', '# Goals\n\nText.', 'front matter'],
    ['goals', article('summary: S.', '# Goals\n\nText.'), '"icon" is missing'],
    ['goals', article('icon: target', '# Goals\n\nText.'), 'export of src/icons.ts'],
    ['goals', article('icon: GoalIcon', 'Text.'), '"# Title" line'],
    ['goals', article('icon: GoalIcon', '# Goals\n\n- A list.'), 'start with a paragraph'],
    ['goals', article('icon: GoalIcon', '# Goals'), 'start with a paragraph'],
    ['goals', article('icon: GoalIcon\nsummary: [a](/b)', '# Goals'), 'plain text'],
  ])('rejects %s with %#', (topic, source, message) => {
    expect(() => parseHelpArticle(topic, source)).toThrow(`help/${topic}.md: `)
    expect(() => parseHelpArticle(topic, source)).toThrow(message)
  })
})

describe('plainText', () => {
  it.each([
    ['A [link](/x) and ![img](/y.png)', 'A link and img'],
    ['*one* _two_ __three__ `four`', 'one two three four'],
    ['!prime and !!prime', 'prime and !prime'],
    ['two\n  lines', 'two lines'],
  ])('%j is %j', (markdown, text) => {
    expect(plainText(markdown)).toBe(text)
  })
})
