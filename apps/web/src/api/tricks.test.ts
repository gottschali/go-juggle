import { describe, expect, it } from 'vitest'
import { trickFieldsFromName } from './tricks'

describe('trickFieldsFromName', () => {
  it('gives a siteswap name its canonical rotation as the siteswap', async () => {
    expect(await trickFieldsFromName('144')).toEqual({ name: '144', siteswap: '441' })
    expect(await trickFieldsFromName(' 531 ')).toEqual({ name: ' 531 ', siteswap: '531' })
  })

  it('leaves a name that is no siteswap without one', async () => {
    expect(await trickFieldsFromName('box')).toEqual({ name: 'box' })
    expect(await trickFieldsFromName('543')).toEqual({ name: '543' })
  })
})
