import { describe, expect, it } from 'vitest'
import { isCancelled } from '@gojuggle/siteswap-core'
import {
  fetchGeneratedSiteswaps,
  fetchLadder,
  fetchLadderText,
  fetchSiteswapInfo,
  streamGeneratedSiteswaps,
} from './siteswap'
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

  it('follows the props of a pattern over its full period', async () => {
    const ladder = await fetchLadder('741', 'full')
    expect(ladder.props).toBe(4)
    expect(ladder.orbits).toBe(1)
    expect(ladder.full_period).toBe(12)
    expect(ladder.beats).toBe(12)
    // 741: one site orbit, four props
    expect(new Set(ladder.throws.map((t) => t.prop)).size).toBe(4)
    expect(new Set(ladder.throws.map((t) => t.orbit)).size).toBe(1)
  })

  it('counts the ladder in beats or periods', async () => {
    expect((await fetchLadder('531', 2)).beats).toBe(6)
    expect((await fetchLadder('531', { beats: 20 })).beats).toBe(20)
    await expect(fetchLadder('54', 'period')).rejects.toThrow()
  })

  it('draws the ladder as text', async () => {
    const text = await fetchLadderText('531', 'period', { hands: 2 })
    expect(text).toContain('●')
    expect(text.split('\n').some((line) => line.startsWith('R'))).toBe(true)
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
    expect([...streamedNotations].sort()).toEqual(collected.siteswaps.map((s) => s.notation).sort())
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

  it('picks one matching pattern at random, ignoring the limit', async () => {
    const params = { props: 3, height: '1-7', period: '1-6' }
    const all = await fetchGeneratedSiteswaps(params)
    const picked = await fetchGeneratedSiteswaps({ ...params, random: true, limit: 1 })
    expect(picked.count).toBe(1)
    expect(picked.truncated).toBeFalsy()
    expect(all.siteswaps.map((s) => s.notation)).toContain(picked.siteswaps[0].notation)
  })

  it('streams the random pick as one batch', async () => {
    const batches: GeneratedSiteswap[][] = []
    const summary = await streamGeneratedSiteswaps(
      { props: 3, height: '1-7', period: '1-6', random: true },
      (batch) => batches.push(batch),
    ).result
    expect(batches).toHaveLength(1)
    expect(batches[0]).toHaveLength(1)
    expect(summary.order).toEqual([batches[0][0].notation])
  })

  it('cancels a stream in progress', async () => {
    const stream = streamGeneratedSiteswaps({ props: 3, height: '1-9', period: '1-8' }, () => {})
    stream.cancel()
    await expect(stream.result).rejects.toSatisfy(isCancelled)
  })
})
