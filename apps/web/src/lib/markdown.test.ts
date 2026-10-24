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
