/**
 * Web Worker host for the pose model.
 *
 * The model takes longer than everything else done to a frame put
 * together, and on the page's own thread the frames wait for it. Here it
 * runs beside them: poseRunner.ts sends a frame's picture every so often
 * and reads the hands back.
 *
 * Talks to poseRunner.ts over postMessage: `init` with where the model is,
 * answered with `ready` or `failed`; then `frame` messages, each answered
 * with a `pose` in the order they came.
 */
import type { PoseFrame } from '@gojuggle/video-tracker-core'
import { createPoseEstimator, type PoseAssets, type PoseEstimator } from './pose'

export type PoseWorkerRequest =
  | { type: 'init'; assets: PoseAssets }
  | { type: 'frame'; t: number; width: number; height: number; bitmap: ImageBitmap }

export type PoseWorkerReply =
  | { type: 'ready' }
  | { type: 'failed'; error: string }
  | { type: 'pose'; frame: PoseFrame }

const reply = (message: PoseWorkerReply) => postMessage(message)

let estimator: PoseEstimator | undefined

addEventListener('message', (event: MessageEvent<PoseWorkerRequest>) => {
  const message = event.data
  if (message.type === 'init') {
    createPoseEstimator(message.assets).then(
      (made) => {
        estimator = made
        reply({ type: 'ready' })
      },
      (error: unknown) => reply({ type: 'failed', error: String(error) }),
    )
    return
  }
  const { t, width, height, bitmap } = message
  let frame: PoseFrame = { t }
  try {
    if (estimator) frame = estimator.estimate(bitmap, t, width, height)
  } catch {
    // A frame the model chokes on has no hands; the next one may.
  }
  bitmap.close()
  reply({ type: 'pose', frame })
})
