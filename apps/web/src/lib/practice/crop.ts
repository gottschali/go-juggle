import type { ClipCrop, PictureRegion } from '@gojuggle/video-tracker-react'

/** The crop as the screen shows it: a mirrored picture shows its part flipped with it. */
export const shownCrop = (crop: ClipCrop, mirror: boolean): ClipCrop =>
  mirror ? { ...crop, x: 1 - crop.x - crop.w } : crop

/** Whether the crop leaves out any of the picture. */
export const isCropped = (crop: ClipCrop) => crop.w < 0.999 || crop.h < 0.999

/** The part of the picture the analysis and the run finder look at; undefined for all of it. */
export const cropRegion = (crop: ClipCrop): PictureRegion | undefined =>
  isCropped(crop) ? { x: crop.x, y: crop.y, width: crop.w, height: crop.h } : undefined

/** The smallest the crop box can be made, as a share of the picture each way. */
export const MIN_CROP = 0.1
