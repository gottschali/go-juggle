import { NetworkError } from 'ky'
import { describe, expect, it } from 'vitest'
import { errorMessage } from './auth'

describe('errorMessage', () => {
  it('says there is no connection for a request that got no answer', () => {
    const err = new NetworkError(new Request('http://localhost/api/v1/tricks'))
    expect(errorMessage(err)).toMatch(/^No connection/)
  })

  it("passes any other error's message through", () => {
    expect(errorMessage(new Error('boom'))).toBe('boom')
  })
})
