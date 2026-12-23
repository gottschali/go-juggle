import { describe, expect, it } from 'vitest'
import {
  directVideo,
  instagramMedia,
  sharedVideoLinks,
  youtubeMedia,
  youtubeEmbedUrl,
  parseVideoStart,
  videoStartUrl,
} from './media'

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
    expect(videoStartUrl('https://youtu.be/abcdefghijk?t=22s', 0)).toBe(
      'https://www.youtube.com/watch?v=abcdefghijk&t=0s',
    )
    expect(videoStartUrl('https://www.youtube.com/watch?v=abcdefghijk', 85)).toBe(
      'https://www.youtube.com/watch?v=abcdefghijk&t=85s',
    )
    expect(videoStartUrl('https://example.org/video.mp4?x=1', 85)).toBe(
      'https://example.org/video.mp4?x=1#t=85',
    )
    for (const url of [
      'https://example.org/share',
      'https://instagram.com/p/abc/',
      'https://notyoutube.com/watch?v=abcdefghijk',
    ]) {
      expect(videoStartUrl(url, 85)).toBe(url)
    }
  })
})

describe('youtubeMedia', () => {
  it.each([
    ['https://youtu.be/abc_12-3456?si=secret&t=2', 2],
    ['https://www.youtube.com/shorts/abc_12-3456?t=1m25s', 85],
    ['https://m.youtube.com/watch?v=abc_12-3456#t=2s', 2],
    ['https://youtube.com/embed/abc_12-3456?start=0', 0],
  ] as const)('reads %s', (raw, start) => {
    const video = youtubeMedia(raw)
    expect(video).toMatchObject({ id: 'abc_12-3456', startSeconds: start })
    expect(video?.url).not.toContain('si=')
    expect(youtubeEmbedUrl(video!.id, video!.startSeconds)).toBe(
      `https://www.youtube-nocookie.com/embed/abc_12-3456?playsinline=1&mute=1&start=${start}`,
    )
  })
  it.each([
    'https://youtu.be/short',
    'http://youtube.com/watch?v=abc_12-3456',
    'https://youtube.com.example.com/watch?v=abc_12-3456',
    'https://youtu.be@example.com/abc_12-3456',
    'https://youtube.com/shorts/abc_12-3456/more',
    'https://youtube.com/watch?v=abc_12-3456%2F',
  ])('rejects %s', (raw) => expect(youtubeMedia(raw)).toBeNull())
})

describe('directVideo', () => {
  it('keeps the Polybox page as a fallback and seeks on its download endpoint', () => {
    const url = 'https://polybox.ethz.ch/index.php/s/testShare/'
    expect(directVideo(url, 2)).toEqual({ host: 'polybox.ethz.ch', url, src: url + 'download#t=2' })
    expect(directVideo(url + 'download')?.src).toBe(url + 'download')
  })
  it('preserves signed queries and lets zero override a cue', () => {
    expect(directVideo('https://example.org/a.MP4?key=abc#t=9', 0)?.src).toBe(
      'https://example.org/a.MP4?key=abc#t=0',
    )
  })
  it.each([
    'https://example.org/?file=a.mp4',
    'https://cdn.example.org/stream/123?signature=a%2Bb&expires=1234',
    'https://polybox.ethz.ch.example.org/s/test',
    'https://polybox.ethz.ch/s/test/extra',
  ])('tries %s unchanged without applying a provider rewrite', (url) => {
    expect(directVideo(url, 12)).toEqual({ host: new URL(url).host, url, src: url + '#t=12' })
  })
  it.each(['http://example.org/a.mp4', 'https://user@example.org/a.mov', 'bad'])(
    'leaves %s external',
    (url) => expect(directVideo(url)).toBeNull(),
  )
})

describe('sharedVideoLinks', () => {
  it('keeps the cue on a shared Short and removes tracking parameters', () => {
    expect(
      sharedVideoLinks(['Watch https://youtube.com/shorts/abcdefghijk?si=secret&t=1m25s']),
    ).toEqual(['https://www.youtube.com/shorts/abcdefghijk?t=85'])
  })
  it('offers distinct permalinks in order across URL, caption and title', () => {
    expect(
      sharedVideoLinks([
        'https://instagram.com/reel/ABC?igsh=private',
        'Watch (https://www.instagram.com/reel/ABC/).\nhttps://m.instagram.com/p/second_1/, https://example.com',
        'https://instagram.com/p/second_1',
      ]),
    ).toEqual(['https://www.instagram.com/reel/ABC/', 'https://www.instagram.com/p/second_1/'])
  })
  it('does not extract links from redirects, lookalike hosts or unsupported paths', () => {
    expect(
      sharedVideoLinks([
        'https://example.com/?next=https://instagram.com/p/ABC',
        'https://instagram.com.example.com/p/ABC',
        'https://instagram.com/share/reel/ABC',
        'https://instagram.com/profile/',
        'http://instagram.com/p/ABC',
      ]),
    ).toEqual([])
  })
})
