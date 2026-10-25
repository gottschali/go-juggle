import { describe, expect, it } from 'vitest'
import { describeError, reportAddress, reportMailto } from './errorReport'

describe('describeError', () => {
  it('shows a route error response by its status', () => {
    // What react-router throws for a URL no route matches.
    const response = {
      status: 404,
      statusText: 'Not Found',
      internal: true,
      data: 'No route matches URL "/nope"',
    }
    expect(describeError(response)).toEqual({
      status: 404,
      summary: '404 Not Found',
      details: '404 Not Found\nNo route matches URL "/nope"',
    })
  })

  it('shows an Error by its name, message and stack, without repeating the summary', () => {
    const error = new TypeError('x is undefined')
    error.stack = 'TypeError: x is undefined\n    at f (a.js:1:2)'
    expect(describeError(error)).toEqual({
      summary: 'TypeError: x is undefined',
      details: 'TypeError: x is undefined\n    at f (a.js:1:2)',
    })
  })

  it('shows anything else thrown as text', () => {
    expect(describeError('oops').summary).toBe('oops')
    expect(describeError({ code: 7 }).summary).toBe('{"code":7}')
  })
})

describe('reportMailto', () => {
  it('addresses the report and carries the description, the error and the page', () => {
    const href = reportMailto('Go Juggle: 404', '404 Not Found', 'Followed a link', 'Page: /nope')
    expect(href.startsWith(`mailto:${reportAddress}?subject=Go%20Juggle%3A%20404&body=`)).toBe(true)
    const body = decodeURIComponent(href.split('&body=')[1])
    expect(body).toMatch(/^Followed a link\n/)
    expect(body).toContain('404 Not Found')
    expect(body).toMatch(/Page: \/nope$/)
  })

  it('shortens a long stack so the link stays whole', () => {
    const href = reportMailto('s', 'x'.repeat(5000), '', 'Page: /')
    expect(decodeURIComponent(href)).toContain('[...shortened]')
    expect(href.length).toBeLessThan(2000)
  })
})
