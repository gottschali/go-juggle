/** Whether a trick's media link is a picture or GIF to show inline, rather than a page to link to. */
export const isImageUrl = (url: string) => /\.(gif|png|jpe?g|webp)(\?.*)?$/i.test(url)

/** Animations known to be drawn on plain white, which can be blended into the page (see TrickMedia.module.css). */
export const isOnWhite = (url: string) => /^https?:\/\/(www\.)?libraryofjuggling\.com\//i.test(url)

/** Only accept direct Instagram permalinks. Never forward share tokens to the player. */
export function instagramMedia(url: string) {
  const match =
    /^https:\/\/(?:(?:www|m)\.)?instagram\.com\/(p|reel)\/([\w-]+)\/?(?:[?#].*)?$/i.exec(url)
  if (!match) return null
  const kind = match[1]
  if (kind !== 'p' && kind !== 'reel') return null
  const postId = match[2]
  return { kind, postId, url: `https://www.instagram.com/${kind}/${postId}/` } as const
}

/** Share targets can receive a URL, a caption, or both. Never follow redirects
 * or search inside an unrelated URL for a nested video address. */
export function sharedVideoLinks(fields: string[]) {
  const links = new Set<string>()
  for (const field of fields) {
    for (const match of field.matchAll(/(?:^|[\s(<"'“])(https:\/\/[^\s<>"'”]+)/gi)) {
      const url = match[1].replace(/[.,!;:)\]]+$/, '')
      const media = instagramMedia(url)
      if (media) links.add(media.url)
      const yt = youtubeMedia(url)
      if (yt)
        links.add(
          yt.url + (yt.startSeconds == null ? '' : (yt.short ? '?' : '&') + 't=' + yt.startSeconds),
        )
    }
  }
  return [...links]
}

/** Seconds, m:ss or h:mm:ss. Blank means no cue, distinct from 0:00. */
export function parseVideoStart(value: string): number | undefined {
  const input = value.trim()
  if (!/^\d+(?::[0-5]\d){0,2}$/.test(input)) return undefined
  const seconds = input.split(':').reduce((sum, part) => sum * 60 + Number(part), 0)
  return seconds <= 2147483647 ? seconds : undefined
}

function youtubeTime(raw: string | null) {
  if (!raw) return undefined
  const parts = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(raw)
  if (!parts) return parseVideoStart(raw)
  const [, h = '0', m = '0', s = '0'] = parts
  return parseVideoStart(String(Number(h) * 3600 + Number(m) * 60 + Number(s)))
}

/** Extract a single video and cue without forwarding share tokens or playlist parameters. */
export function youtubeMedia(raw: string) {
  if (
    !/^https:\/\/(?:youtu\.be|(?:(?:www|m)\.)?youtube\.com)\//i.test(raw) ||
    /\\|\/\./.test(raw.split(/[?#]/)[0])
  )
    return null
  const url = new URL(raw)
  const short = url.pathname.startsWith('/shorts/')
  const id =
    url.hostname === 'youtu.be'
      ? /^\/([\w-]+)\/?$/.exec(url.pathname)?.[1]
      : url.pathname === '/watch'
        ? url.searchParams.get('v')
        : /^\/(?:shorts|embed)\/([\w-]+)\/?$/.exec(url.pathname)?.[1]
  if (!id || !/^[\w-]{11}$/.test(id)) return null
  const startSeconds = youtubeTime(
    url.searchParams.get('t') ??
      url.searchParams.get('start') ??
      new URLSearchParams(url.hash.slice(1)).get('t'),
  )
  return {
    id,
    short,
    startSeconds,
    url: short ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}`,
  }
}

export function youtubeEmbedUrl(id: string, startSeconds?: number) {
  const url = new URL(`https://www.youtube-nocookie.com/embed/${id}`)
  url.searchParams.set('playsinline', '1')
  url.searchParams.set('mute', '1')
  if (startSeconds != null) url.searchParams.set('start', String(startSeconds))
  return url.href
}

const videoFile = /\.(mp4|webm|ogv|m4v|mov)$/i

/**
 * A signed or redirected video may have no file extension. Let the browser
 * try any HTTPS media URL after activation, without probing it beforehand.
 * Keep the original page as a fallback for unknown hosts and share links.
 */
export function directVideo(raw: string, seconds?: number) {
  if (!URL.canParse(raw)) return null
  const url = new URL(raw)
  if (url.protocol !== 'https:' || url.username || url.password) return null
  const share =
    url.origin === 'https://polybox.ethz.ch' &&
    /^\/(?:index\.php\/)?s\/[\w-]+(?:\/download)?\/?$/.test(url.pathname)
  if (share) {
    url.pathname = url.pathname.replace(/(?:\/download)?\/?$/, '/download')
  }
  if (seconds != null) url.hash = `t=${seconds}`
  return { host: url.host, src: url.href, url: videoStartUrl(raw, seconds) }
}

/** Keep the stored link intact. Only add a seek position to supported playback URLs. */
export function videoStartUrl(raw: string, seconds?: number): string {
  if (seconds == null || !URL.canParse(raw)) return raw
  const url = new URL(raw)
  const youtube = youtubeMedia(raw)
  if (youtube) {
    const url = new URL(`https://www.youtube.com/watch?v=${youtube.id}`)
    url.searchParams.set('t', `${seconds}s`)
    return url.href
  }
  if (videoFile.test(url.pathname) && (!url.hash || url.hash.startsWith('#t='))) {
    url.hash = `t=${seconds}`
    return url.href
  }
  return raw
}
