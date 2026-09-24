import { describe, expect, it } from 'vitest'
import { isCancelled } from '@gojuggle/siteswap-core'
import { fetchGeneratedSiteswaps, fetchSiteswapInfo, streamGeneratedSiteswaps } from './siteswap'
import type { GeneratedSiteswap } from './types'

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

  it('streams the same siteswaps the collecting call returns', async () => {
    const params = { props: 3, height: '1-7', period: '1-5' }
    const collected = await fetchGeneratedSiteswaps(params)

    const batches: GeneratedSiteswap[][] = []
    const summary = await streamGeneratedSiteswaps(params, (batch) => batches.push(batch)).result

    const streamedNotations = batches.flat().map((s) => s.notation)
    expect(summary.count).toBe(collected.count)
    expect(streamedNotations.length).toBe(collected.count)
    expect([...streamedNotations].sort()).toEqual(
      collected.siteswaps.map((s) => s.notation).sort(),
    )
    // The patterns go out unsorted; `order` is what puts them back in the
    // order the collecting call would have returned them in.
    expect(summary.order).toEqual(collected.siteswaps.map((s) => s.notation))
    expect(summary.siteswaps ?? []).toHaveLength(0)
  })

  it('stops at the requested limit and says so', async () => {
    const result = await fetchGeneratedSiteswaps({
      props: 3,
      height: '1-7',
      period: '1-6',
      limit: 12,
    })
    expect(result.count).toBe(12)
    expect(result.siteswaps).toHaveLength(12)
    expect(result.truncated).toBe(true)
  })

  it('cancels a stream in progress', async () => {
    const stream = streamGeneratedSiteswaps({ props: 3, height: '1-9', period: '1-8' }, () => {})
    stream.cancel()
    await expect(stream.result).rejects.toSatisfy(isCancelled)
  })
})
