import { describe, expect, it } from 'vitest'
import { headingId, renderInlineMarkdown, renderMarkdown } from './markdown'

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

describe('renderMarkdown: callouts', () => {
  it("draws a block quote naming a kind as a callout, the kind's name its title", () => {
    const html = renderMarkdown('> [!WARNING]\n> Mind the *gap*.')
    expect(html).toContain('<div data-callout="warning" role="note">')
    expect(html).toContain('data-markdown-icon="callout-warning"')
    expect(html).toContain('Warning</p>')
    expect(html).toContain('<p>Mind the <em>gap</em>.</p>')
    expect(html).not.toContain('<blockquote>')
  })

  it('takes a title of its own and any Markdown in it, an embed included', () => {
    const html = renderMarkdown('> [!tip] Try it\n> Swap two throws:\n>\n> ```swaps\n> 531\n> ```')
    expect(html).toContain('<div data-callout="tip" role="note">')
    expect(html).toContain('Try it</p>')
    expect(html).not.toContain('>Tip</p>')
    expect(html).toContain('<div data-embed="swaps" data-pattern="531"></div>')
  })

  it('leaves a plain block quote, or an unknown kind, a block quote', () => {
    expect(renderMarkdown('> A quote.')).toContain('<blockquote>')
    expect(renderMarkdown('> [!BOGUS]\n> text')).toContain('<blockquote>')
  })

  it('does not mark a glossary word in its title', () => {
    const html = renderMarkdown('> [!NOTE] Prime patterns\n> A prime siteswap.')
    expect(html).toContain('Prime patterns</p>')
    expect(html).toContain('<span data-term="prime">prime</span>')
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

describe('renderMarkdown: images', () => {
  it('marks registered icons while keeping headings anchored to their text', () => {
    expect(renderMarkdown('## ![](icon:apple) iPhone and iPad')).toContain(
      '<h2 id="iphone-and-ipad"><span data-markdown-icon="apple" aria-hidden="true"></span> iPhone and iPad</h2>',
    )
  })

  it('keeps the fallback text for an unknown icon', () => {
    expect(renderMarkdown('![Other platform](icon:unknown)')).toBe('<p>Other platform</p>\n')
  })

  it("shows a document's own image from its built URL, lazily", () => {
    const html = renderMarkdown('![The ladder](images/p/a.webp "Ladder")', {
      images: { 'images/p/a.webp': '/assets/blog/a-1234.webp' },
    })
    expect(html).toContain(
      '<img src="/assets/blog/a-1234.webp" alt="The ladder" title="Ladder" loading="lazy">',
    )
  })

  it('keeps the path of any other image', () => {
    expect(renderMarkdown('![X](https://example.com/x.png)')).toContain(
      '<img src="https://example.com/x.png" alt="X" loading="lazy">',
    )
  })
})

describe('renderMarkdown: footnotes', () => {
  const html = renderMarkdown(
    'A pattern[^src] about siteswap.\n\n[^src]: Boyce, [Notes](https://a.example), on prime patterns.\n',
  )

  it('numbers a reference, linking it to its note under a Notes heading', () => {
    expect(html).toContain('<a id="footnote-ref-src" href="#footnote-src" data-footnote-ref')
    expect(html).toContain('<h2 id="footnote-label">Notes</h2>')
    expect(html).toMatch(/<li id="footnote-src">[\s\S]*Back to the text/)
  })

  it('leaves glossary words in a note plain', () => {
    expect(html).toContain('<span data-term="siteswap">')
    expect(html).toContain('on prime patterns')
    expect(html).not.toContain('data-term="prime"')
  })
})

describe('renderInlineMarkdown', () => {
  it('renders a line without a paragraph, its links out opening in a new tab', () => {
    expect(renderInlineMarkdown('*First steps* by [A. V.](https://a.example)')).toBe(
      '<em>First steps</em> by <a target="_blank" rel="noreferrer" href="https://a.example">A. V.</a>',
    )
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

describe('renderMarkdown: app links', () => {
  it('leads an app: link to the app it names, its query and hash kept', () => {
    expect(renderMarkdown('[gen](app:generator)')).toBe(
      '<p><a href="/apps/generator">gen</a></p>\n',
    )
    expect(renderMarkdown('[441](app:info?pattern=441)')).toBe(
      '<p><a href="/apps/info?pattern=441">441</a></p>\n',
    )
  })

  it('keeps only the text of a link to an app there is none of', () => {
    expect(renderMarkdown('[x](app:nonsense)')).toBe('<p>x</p>\n')
  })
})

describe('renderMarkdown: embeds', () => {
  it('makes a fence naming an embed its placeholder', () => {
    expect(renderMarkdown('```animation\n531\n```')).toBe(
      '<div data-embed="animation" data-pattern="531"></div>\n',
    )
  })

  it('passes the key=value words after the name on as options', () => {
    expect(renderMarkdown('```animator prop=club dwell=90 oops\n531\n```')).toBe(
      '<div data-embed="animator" data-pattern="531" data-options="prop=club&amp;dwell=90"></div>\n',
    )
  })

  it('makes a siteswap: link a marked mention', () => {
    expect(renderMarkdown('Try [531](siteswap:531) and [the snake](siteswap:50505).')).toBe(
      '<p>Try <span data-siteswap="531">531</span> and <span data-siteswap="50505">the snake</span>.</p>\n',
    )
  })

  it('leaves any other fence as code', () => {
    expect(renderMarkdown('```js\n531\n```')).toContain('<pre><code class="language-js">531')
  })
})
