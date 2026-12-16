import { apiClient } from './client'
import type { components } from './schema'
import { uuidv7 } from '../lib/uuid'

/** Resizes an image for upload and drops camera metadata during encoding. */
export async function prepareWebP(file: File, maxSide: number): Promise<Blob> {
  if (file.size > 10 * 1024 * 1024) throw new Error('Choose an image under 10 MB.')
  const image = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, maxSide / Math.max(image.width, image.height))
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Could not prepare the image.')
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/webp', 0.8),
    )
    if (blob?.type !== 'image/webp') throw new Error('Could not encode the image as WebP.')
    return blob
  } finally {
    image.close()
  }
}

export async function uploadMedia(purpose: 'list_header', image: Blob): Promise<string> {
  const body = new FormData()
  body.set('id', uuidv7())
  body.set('purpose', purpose)
  body.set('file', image, 'image.webp')
  const result = await apiClient
    .post('shared.media', { body })
    .json<components['schemas']['UploadMediaBody']>()
  return result.url
}
