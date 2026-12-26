import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { withDot } from './sessionFavicon'

describe('withDot', () => {
  it('puts the dot over the bottom right corner, last so it draws on top', () => {
    const svg = '<svg viewBox="0 0 50 60"><path d="M0 0"/></svg>'
    expect(withDot(svg, 'DOT')).toBe(
      '<svg viewBox="0 0 50 60"><path d="M0 0"/><circle cx="35" cy="45" r="15" fill="DOT"/></svg>',
    )
  })

  it('places it by an offset viewBox', () => {
    expect(withDot('<svg viewBox="-10 5 20 20"></svg>', 'DOT')).toContain('cx="4" cy="19" r="6"')
  })

  it('leaves an SVG it cannot place a dot on', () => {
    expect(withDot('<svg width="10" height="10"></svg>', 'DOT')).toBeNull()
    expect(withDot('<svg viewBox="0 0 a b"></svg>', 'DOT')).toBeNull()
  })

  it('reads the app icon', () => {
    const icon = readFileSync(new URL('../../public/favicon.svg', import.meta.url), 'utf8')
    expect(withDot(icon, 'DOT')).toMatch(/<circle [^>]*fill="DOT"\/><\/svg>\s*$/)
  })
})
