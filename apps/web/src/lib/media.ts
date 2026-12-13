/** Whether a trick's media link is a picture or GIF to show inline, rather than a page to link to. */
export const isImageUrl = (url: string) => /\.(gif|png|jpe?g|webp)(\?.*)?$/i.test(url)

/** Animations known to be drawn on plain white, which can be blended into the page (see TrickMedia.module.css). */
export const isOnWhite = (url: string) => /^https?:\/\/(www\.)?libraryofjuggling\.com\//i.test(url)
