const faviconUrl = `${import.meta.env.BASE_URL}favicon.svg`

/** The favicon as a picture to draw in a download's corner, if it loads. */
export async function loadLogo(): Promise<HTMLImageElement | undefined> {
  const image = new Image()
  image.src = faviconUrl
  try {
    await image.decode()
    return image
  } catch {
    return undefined
  }
}

/** Hands a file to the browser as a download. */
export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
