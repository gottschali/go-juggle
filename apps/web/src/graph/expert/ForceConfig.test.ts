import { describe, expect, it } from 'vitest'
import { DEFAULT_FORCE_CONFIG, isValidForceConfig } from './ForceConfig'
import { FORCE_PRESETS } from './presets'

describe('DEFAULT_FORCE_CONFIG', () => {
  it('matches the P0-P2 hardcoded baseline values', () => {
    expect(DEFAULT_FORCE_CONFIG.linkDistance).toBe(120)
    expect(DEFAULT_FORCE_CONFIG.chargeStrength).toBe(-500)
    expect(DEFAULT_FORCE_CONFIG.collisionRadius).toBe(50)
    expect(DEFAULT_FORCE_CONFIG.centerStrength).toBe(0.04)
    expect(DEFAULT_FORCE_CONFIG.linkStrength).toBe(1)
  })

  it('is a valid ForceConfig', () => {
    expect(isValidForceConfig(DEFAULT_FORCE_CONFIG)).toBe(true)
  })
})

describe('isValidForceConfig', () => {
  it('rejects missing fields, non-numbers, and non-objects', () => {
    expect(isValidForceConfig(null)).toBe(false)
    expect(isValidForceConfig({})).toBe(false)
    expect(isValidForceConfig({ ...DEFAULT_FORCE_CONFIG, linkDistance: 'x' })).toBe(false)
    expect(isValidForceConfig('nope')).toBe(false)
  })
})

describe('FORCE_PRESETS', () => {
  it('has exactly Tight, Readable, Airy with valid configs', () => {
    expect(FORCE_PRESETS.map((p) => p.id)).toEqual(['tight', 'readable', 'airy'])
    for (const preset of FORCE_PRESETS) expect(isValidForceConfig(preset.config)).toBe(true)
  })

  it('Readable equals DEFAULT_FORCE_CONFIG', () => {
    const readable = FORCE_PRESETS.find((p) => p.id === 'readable')
    expect(readable?.config).toEqual(DEFAULT_FORCE_CONFIG)
  })
})
