import { describe, expect, it } from 'vitest'
import { instagramMedia } from './media'

describe('instagramMedia', () => {
  it.each([
    ['https://www.instagram.com/p/Dbk8tuHool_/?igsh=secret#part', 'p', 'Dbk8tuHool_'],
    ['https://instagram.com/reel/DfxluT7sQaE?utm_source=share', 'reel', 'DfxluT7sQaE'],
    ['https://m.instagram.com/p/a-B_2', 'p', 'a-B_2'],
  ])('normalizes %s', (input, kind, postId) => {
    expect(instagramMedia(input)).toEqual({
      kind,
      postId,
      url: `https://www.instagram.com/${kind}/${postId}/`,
    })
  })

  it.each([
    'http://instagram.com/p/id/',
    'https://notinstagram.com/p/id/',
    'https://instagram.com.example.org/p/id/',
    'https://www.instagram.com@example.org/reel/id/',
    'https://instagram.com/reel/',
    'https://instagram.com/p/id/embed/',
    'https://instagram.com/p/a%2Fb',
    'https://instagram.com/p/../reel/id',
    'https://instagram.com/stories/id/',
    'https://instagram.com/p/id.jpg',
    'not a URL',
  ])('rejects %s', (input) => {
    expect(instagramMedia(input)).toBeNull()
  })
})
