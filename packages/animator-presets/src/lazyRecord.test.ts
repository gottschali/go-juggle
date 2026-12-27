import { expect, it, vi } from 'vitest'
import { lazyRecord } from './lazyRecord'

it('makes a value when it is first read, once', () => {
  const a = vi.fn(() => ({ n: 1 }))
  const b = vi.fn(() => ({ n: 2 }))
  const record = lazyRecord({ a, b })
  expect(Object.keys(record)).toEqual(['a', 'b'])
  expect('a' in record).toBe(true)
  expect(a).not.toHaveBeenCalled()
  expect(record.a).toBe(record.a)
  expect(a).toHaveBeenCalledTimes(1)
  expect(b).not.toHaveBeenCalled()
  expect({ ...record }).toEqual({ a: { n: 1 }, b: { n: 2 } })
})
