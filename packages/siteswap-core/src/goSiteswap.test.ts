import { describe, expect, it } from 'vitest'
import { GO_API_FUNCTIONS, getGoSiteswap } from './goSiteswap'

// Sanity check that the WASM module loads and registers the API surface
// GoSiteswapApi declares. Behavioral coverage of individual functions lives
// with their app-level callers in apps/web/src/api/siteswap.test.ts, since
// this package doesn't own the typed response shapes.
describe('goSiteswap loader', () => {
  it('registers exactly the functions GoSiteswapApi declares', async () => {
    const api = await getGoSiteswap()
    expect(Object.keys(api).sort()).toEqual([...GO_API_FUNCTIONS].sort())
  })
})
