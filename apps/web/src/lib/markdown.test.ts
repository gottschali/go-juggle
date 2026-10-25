import { describe, expect, it } from 'vitest'
import { headingId, renderMarkdown } from './markdown'

describe('headingId', () => {
  it('joins the words with hyphens', () => {
    expect(headingId('Spaced repetition')).toBe('spaced-repetition')
    expect(headingId("Copying someone's trick")).toBe('copying-someone-s-trick')
  })

  it('ignores inline markup', () => {
    expect(headingId('The <em>bar</em>')).toBe('the-bar')
  })
})

describe('renderMarkdown', () => {
  it('anchors the headings below the title', () => {
    const html = renderMarkdown('# Plans\n\n## Up next\n\ntext')
    expect(html).toContain('<h1>Plans</h1>')
    expect(html).toContain('<h2 id="up-next">Up next</h2>')
  })
})

describe('renderMarkdown: glossary terms', () => {
  it('marks the first mention of a term', () => {
    const html = renderMarkdown('A prime siteswap. Another prime one.')
    expect(html).toContain('A <span data-term="prime">prime</span> <span data-term="siteswap">')
    expect(html.match(/data-term="prime"/g)).toHaveLength(1)
  })

  it('finds aliases, any case, and multi-word terms across a line break', () => {
    const html = renderMarkdown('Two Orbits in the state\ngraph.')
    expect(html).toContain('<span data-term="orbit">Orbits</span>')
    expect(html).toContain('<span data-term="state-graph">state\ngraph</span>')
    expect(html).not.toContain('data-term="state"')
  })

  it('matches whole words only', () => {
    expect(renderMarkdown('Primer, superstate')).not.toContain('data-term')
  })

  it('leaves headings, links and code alone', () => {
    const html = renderMarkdown('## Prime\n\n[prime](/x) and `prime`')
    expect(html).not.toContain('data-term')
  })

  it('escapes with a bang', () => {
    expect(renderMarkdown('!prime')).toBe('<p>prime</p>\n')
    expect(renderMarkdown('!!prime')).toBe('<p>!prime</p>\n')
  })

  it('leaves the own term plain on its page', () => {
    expect(renderMarkdown('A prime', { ownTerm: 'prime' })).not.toContain('data-term')
  })
})

describe('renderMarkdown: math', () => {
  const math = (tex: string, display: boolean) => `[${display ? 'D' : 'I'}:${tex}]`

  it('typesets inline and block math', () => {
    const html = renderMarkdown('Throws $a_i$ here.\n\n$$\nb = 3\n$$\n', { math })
    expect(html).toContain('Throws [I:a_i] here.')
    expect(html).toContain('[D:b = 3]')
  })

  it('leaves dollars alone without a renderer', () => {
    expect(renderMarkdown('$5 and $6')).toContain('$5 and $6')
  })
})

describe('renderMarkdown: help links', () => {
  it('marks a link to a help article, its text kept', () => {
    expect(renderMarkdown('On a [**list**](/help/lists#goals) item')).toBe(
      '<p>On a <span data-help-link="/help/lists#goals"><strong>list</strong></span> item</p>\n',
    )
  })

  it('leaves every other link alone', () => {
    for (const href of ['/help', '/help/nonsense', '/apps/lists', 'https://example.com'])
      expect(renderMarkdown(`[x](${href})`)).toBe(`<p><a href="${href}">x</a></p>\n`)
  })
})
