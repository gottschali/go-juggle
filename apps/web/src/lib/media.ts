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

/** Seconds, m:ss or h:mm:ss. Blank means no cue, distinct from 0:00. */
export function parseVideoStart(value: string): number | undefined {
  const input = value.trim()
  if (!/^\d+(?::[0-5]\d){0,2}$/.test(input)) return undefined
  const seconds = input.split(':').reduce((sum, part) => sum * 60 + Number(part), 0)
  return seconds <= 2147483647 ? seconds : undefined
}

/** Keep the stored link intact. Only add a seek position to supported playback URLs. */
export function videoStartUrl(raw: string, seconds?: number): string {
  if (seconds == null || !URL.canParse(raw)) return raw
  const url = new URL(raw)
  if (
    (url.hostname === 'youtu.be' && url.pathname.length > 1) ||
    (/^(www\.|m\.)?youtube\.com$/.test(url.hostname) &&
      url.pathname === '/watch' &&
      url.searchParams.has('v'))
  ) {
    url.searchParams.set('t', `${seconds}s`)
    return url.href
  }
  if (/\.(mp4|webm|ogv)$/i.test(url.pathname) && (!url.hash || url.hash.startsWith('#t='))) {
    url.hash = `t=${seconds}`
    return url.href
  }
  return raw
}
