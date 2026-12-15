import { describe, expect, it } from 'vitest'
import { compatiblePatternsHref, looksLikePassing, parsePassingInterface } from './passingInterface'

describe('parsePassingInterface', () => {
  it('reads p, s and ? a beat each, in any case', () => {
    expect(parsePassingInterface('PsS')).toEqual(['p', 's', 's'])
    expect(parsePassingInterface('p?s')).toEqual(['p', '?', 's'])
  })

  it('takes only an odd number of beats, up to the generator longest period', () => {
    expect(parsePassingInterface('')).toBeNull()
    expect(parsePassingInterface('ps')).toBeNull()
    expect(parsePassingInterface('psx')).toBeNull()
    expect(parsePassingInterface('p'.repeat(11))).not.toBeNull()
    expect(parsePassingInterface('p'.repeat(13))).toBeNull()
  })
})

describe('looksLikePassing', () => {
  it('needs passes, selves and at least 5 clubs', () => {
    expect(looksLikePassing({ passing_interface: 'pss', props: 7 })).toBe(true) // 966
    expect(looksLikePassing({ passing_interface: 'pss', props: 3 })).toBe(false) // 531
    expect(looksLikePassing({ passing_interface: 'ppp', props: 7 })).toBe(false) // 975, all passes
    expect(looksLikePassing({ passing_interface: 's', props: 6 })).toBe(false) // 6, all selves
    expect(looksLikePassing({ props: 8 })).toBe(false) // an even period has none
  })
})

it('links to the generator search for the compatible patterns', () => {
  expect(compatiblePatternsHref('pss', 7)).toBe(
    '/apps/generator?props=7&height=0-13&passing=pss&period=3-3',
  )
})
