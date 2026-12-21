import { describe, expect, it } from 'vitest'
import { instagramMedia, parseVideoStart, videoStartUrl } from './media'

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

describe('video start times', () => {
  it.each([
    ['0:00', 0],
    ['85', 85],
    ['1:25', 85],
    ['1:02:03', 3723],
  ] as const)('reads %s', (time, seconds) => {
    expect(parseVideoStart(time)).toBe(seconds)
  })
  it.each(['', '-1', '1:60', '1:2', '0:70:01', '1.5', '2147483648'])('rejects %s', (time) => {
    expect(parseVideoStart(time)).toBeUndefined()
  })
  it('uses timed links only for known players', () => {
    expect(videoStartUrl('https://youtu.be/abc?t=22s', 0)).toBe('https://youtu.be/abc?t=0s')
    expect(videoStartUrl('https://www.youtube.com/watch?v=abc', 85)).toBe(
      'https://www.youtube.com/watch?v=abc&t=85s',
    )
    expect(videoStartUrl('https://example.org/video.mp4?x=1', 85)).toBe(
      'https://example.org/video.mp4?x=1#t=85',
    )
    for (const url of [
      'https://example.org/share',
      'https://instagram.com/p/abc/',
      'https://notyoutube.com/watch?v=abc',
    ]) {
      expect(videoStartUrl(url, 85)).toBe(url)
    }
  })
})
