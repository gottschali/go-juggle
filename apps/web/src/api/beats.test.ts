import { describe, expect, it } from 'vitest'
import { fetchSiteswapInfo } from './siteswap'

// The beats come from the Go WASM module (built by `make wasm`), so these
// expectations double as a parity suite against the behavior the trainer
// originally observed with the universal-siteswap library.

const beats = async (pattern: string) => (await fetchSiteswapInfo(pattern)).beats

const texts = async (pattern: string, juggler = 0) =>
  (await beats(pattern))?.[juggler]?.map((t) => t.text)

describe('SiteswapInfo.beats', () => {
  it('splits a vanilla pattern into one beat per throw', async () => {
    expect(await beats('531')).toHaveLength(1)
    expect(await texts('531')).toEqual(['5', '3', '1'])
  })

  it('renders a multiplex beat as a single bracketed beat', async () => {
    expect(await texts('[43]23')).toEqual(['[43]', '2', '3'])
  })

  it('renders a sync beat as a single parenthesised beat followed by a rest', async () => {
    const [row] = (await beats('(4,4)'))!
    expect(row.map((t) => t.text)).toEqual(['(4,4)', ''])
    expect(row.map((t) => t.is_rest)).toEqual([false, true])
  })

  it('uses extended characters for throws above 9', async () => {
    expect(await texts('b97')).toEqual(['b', '9', '7'])
  })

  it('captures the numeric throw heights for each beat', async () => {
    const [row] = (await beats('[43]23'))!
    expect(row[0].heights).toEqual([4, 3])
    expect(row[1].heights).toEqual([2])
    const [sync] = (await beats('(4,4)'))!
    expect(sync[1].heights).toEqual([])
  })

  it('has a row per juggler for a passing pattern', async () => {
    expect(await beats('<3p|3p>')).toHaveLength(2)
    expect(await texts('<3p|3p>', 0)).toEqual(['3p'])
    expect(await texts('<3p|3p>', 1)).toEqual(['3p'])
  })

  it('spells out an asterisk pattern with hands swapped', async () => {
    expect(await texts('(6x,4)*')).toEqual(['(6x,4)', '', '(4,6x)', ''])
  })

  it('has none for an invalid or unparseable pattern', async () => {
    for (const pattern of ['[43]2', '!!!', '   ']) {
      const info = await fetchSiteswapInfo(pattern)
      expect(info.valid, pattern).toBe(false)
      expect(info.error, pattern).toBeTruthy()
      expect(info.beats, pattern).toBeUndefined()
    }
  })
})
