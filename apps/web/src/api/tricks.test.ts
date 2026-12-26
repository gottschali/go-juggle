import { describe, expect, it } from 'vitest'
import { trickFieldsFromName, trickLabel } from './tricks'

describe('trickLabel', () => {
  const five = { name: 'Five Ball Cascade', siteswap: '5', community: true }

  it('names a community trick for the prop it is shown with', () => {
    expect(trickLabel(five)).toBe('Five Ball Cascade')
    expect(trickLabel(five, 'balls')).toBe('Five Ball Cascade')
    expect(trickLabel(five, 'clubs')).toBe('Five Club Cascade')
    expect(trickLabel({ ...five, prop: 'rings' }, 'clubs')).toBe('Five Ring Cascade')
  })

  it('leaves other names alone', () => {
    expect(trickLabel({ ...five, community: false }, 'clubs')).toBe('Five Ball Cascade')
    expect(trickLabel({ ...five, name: 'Cascade' }, 'clubs')).toBe('Cascade')
    expect(trickLabel({ name: null, siteswap: '441', community: true }, 'clubs')).toBe('441')
  })
})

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
