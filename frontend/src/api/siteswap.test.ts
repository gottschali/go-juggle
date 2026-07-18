import { describe, expect, it } from 'vitest'
import { fetchGeneratedSiteswaps, fetchSiteswapInfo } from './siteswap'

// Sanity checks that the WASM-backed API fetchers return the same response
// shapes the HTTP API produced (they wrap the identical Go service layer via
// @gojuggle/siteswap-core).

describe('siteswap API (WASM-backed)', () => {
  it('computes siteswap info locally', async () => {
    const info = await fetchSiteswapInfo('531')
    expect(info.valid).toBe(true)
    expect(info.props).toBe(3)
    expect(info.period).toBe(3)
  })

  it('reports invalid patterns without throwing', async () => {
    const info = await fetchSiteswapInfo('543')
    expect(info.valid).toBe(false)
    expect(info.error).toBeTruthy()
  })

  it('generates siteswaps locally', async () => {
    const result = await fetchGeneratedSiteswaps({
      props: 3,
      height: '1-5',
      period: '3',
    })
    expect(result.count).toBeGreaterThan(0)
    expect(result.siteswaps.length).toBe(result.count)
    const notations = result.siteswaps.map((s) => s.notation)
    expect(notations).toContain('531')
  })
})
