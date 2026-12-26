import type { PoseFrame } from '@gojuggle/video-tracker-core'
import { createPoseEstimator, type PoseAssets, type PoseSource } from './pose'
import type { PoseWorkerReply, PoseWorkerRequest } from './pose.worker'

/** Finds the hands in the frames it is given, and hands them all back at the end. */
export interface PoseRunner {
  /**
   * Takes the frame now on the canvas. `source` is the same frame where it
   * can be read without a copy, for a model on the page's own thread.
   * Resolves once the frame is taken in, which waits when too many are
   * still to be looked at.
   */
  push(
    canvas: HTMLCanvasElement,
    source: PoseSource,
    t: number,
    width: number,
    height: number,
  ): Promise<void>
  /** The hands in the frames done so far, in order. */
  readonly frames: readonly PoseFrame[]
  /** The hands in every frame pushed, in order, once the last is done. */
  finish(): Promise<PoseFrame[]>
  close(): void
  /** Whether the model runs in a worker, beside the reading of the frames. */
  worker: boolean
}

/**
 * How many frames may wait for the model. Each is a copy of the picture,
 * so a clip read much faster than the model works must not pile them up.
 */
const MAX_WAITING = 3

/** The model in a worker. Rejects when the worker or the model in it does not start. */
function workerRunner(assets: PoseAssets): Promise<PoseRunner> {
  return new Promise((resolve, reject) => {
    // A classic worker, not a module one: the model's loader script is made
    // for importScripts, which a module worker does not have. The app's
    // build bundles the worker into one classic script. Vite's dev server
    // serves it as a module, which then does not start, and the model runs
    // on the page's thread instead.
    const worker = new Worker(new URL('./pose.worker.ts', import.meta.url))
    const frames: PoseFrame[] = []
    let waiting = 0
    let failed: Error | undefined
    /** Called at every answer, by whoever waits for the worker to catch up. */
    let caughtUp = () => {}
    const answer = (): Promise<void> => {
      const { promise, resolve } = Promise.withResolvers<void>()
      caughtUp = resolve
      return promise
    }
    const fail = (error: Error) => {
      failed = error
      worker.terminate()
      reject(error)
      caughtUp()
    }
    worker.addEventListener('error', (event) => fail(new Error(event.message || 'worker error')))
    worker.addEventListener('message', (event: MessageEvent<PoseWorkerReply>) => {
      const message = event.data
      if (message.type === 'failed') return fail(new Error(message.error))
      if (message.type === 'pose') {
        frames.push(message.frame)
        waiting--
        return caughtUp()
      }
      resolve({
        worker: true,
        frames,
        async push(canvas, _source, t, width, height) {
          while (waiting >= MAX_WAITING && !failed) await answer()
          if (failed) throw failed
          const bitmap = await createImageBitmap(canvas)
          waiting++
          const request: PoseWorkerRequest = { type: 'frame', t, width, height, bitmap }
          worker.postMessage(request, [bitmap])
        },
        async finish() {
          while (waiting > 0 && !failed) await answer()
          if (failed) throw failed
          return frames
        },
        close: () => worker.terminate(),
      })
    })
    // On the processor unless told otherwise. On the graphics card the model
    // holds up reading the frames back, which waits for the same chip: a
    // phone took 21.9 s over a clip that way and 12.0 s this way.
    const init: PoseWorkerRequest = {
      type: 'init',
      assets: { ...assets, delegate: assets.delegate ?? 'CPU' },
    }
    worker.postMessage(init)
  })
}

/** The model on the page's own thread: every frame waits for it. */
async function inlineRunner(assets: PoseAssets): Promise<PoseRunner> {
  const estimator = await createPoseEstimator(assets)
  const frames: PoseFrame[] = []
  return {
    worker: false,
    frames,
    push(_canvas, source, t, width, height) {
      frames.push(estimator.estimate(source, t, width, height))
      return Promise.resolve()
    },
    finish: () => Promise.resolve(frames),
    close: () => estimator.close(),
  }
}

/**
 * Loads the pose model, in a worker where that works, so that finding the
 * hands goes on beside reading the frames rather than between them, and on
 * the page's own thread where it does not (no workers, or a worker the
 * model's loader does not start in).
 */
export function createPoseRunner(assets: PoseAssets): Promise<PoseRunner> {
  if (typeof Worker === 'undefined' || typeof createImageBitmap === 'undefined') {
    return inlineRunner(assets)
  }
  return workerRunner(assets).catch(() => inlineRunner(assets))
}
