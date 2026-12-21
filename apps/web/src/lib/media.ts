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
