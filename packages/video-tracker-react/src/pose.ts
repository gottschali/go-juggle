import type { PoseFrame } from '@gojuggle/video-tracker-core'

/**
 * Where the pose model's files are. The runtime (a loader script and a
 * WebAssembly binary, from @mediapipe/tasks-vision) must be served by the
 * app itself; the host bundles them, since how to get an asset's URL is the
 * bundler's business. The model may be fetched from anywhere that allows it.
 */
export interface PoseAssets {
  wasmLoader: string
  wasmBinary: string
  model: string
  /**
   * What the model computes on. Left out, the processor when it runs in a
   * worker and the graphics card, where there is one, on the page's own
   * thread. In a worker the graphics card is the slower whole: reading the
   * frames back waits for the same chip.
   */
  delegate?: 'GPU' | 'CPU'
}

/** A frame to find the pose in: the video showing it, a canvas it was drawn to, or a copy of that. */
export type PoseSource = HTMLVideoElement | HTMLCanvasElement | ImageBitmap

export interface PoseEstimator {
  /**
   * The hands and face in one frame, in pixels of a picture `width` by
   * `height`. Frames must be given in increasing time.
   */
  estimate(source: PoseSource, t: number, width: number, height: number): PoseFrame
  close(): void
}

/** MediaPipe's pose landmarks that matter here. Left and right are the person's own. */
const NOSE = 0
const EARS = [7, 8]
const HANDS = {
  left: [15, 17, 19],
  right: [16, 18, 20],
}
/** Below this visibility a landmark is the model's guess at something hidden. */
const VISIBLE = 0.3

const CACHE = 'video-tracker-pose'

/**
 * The model's bytes, from the browser's cache when they were fetched
 * before: it is a few megabytes and does not change.
 */
async function loadModel(url: string): Promise<Uint8Array> {
  const store = 'caches' in globalThis ? await caches.open(CACHE).catch(() => undefined) : undefined
  let response = await store?.match(url)
  if (!response) {
    response = await fetch(url)
    if (!response.ok) throw new Error(`The pose model could not be loaded (${response.status})`)
    await store?.put(url, response.clone()).catch(() => undefined)
  }
  return new Uint8Array(await response.arrayBuffer())
}

/**
 * Loads the pose model (MediaPipe's Pose Landmarker) and returns something
 * that finds the juggler's hands and face in a video frame. Nothing is
 * downloaded until this is called, and the library itself is imported
 * here, so a page that never analyses a video never pays for it.
 */
export async function createPoseEstimator(assets: PoseAssets): Promise<PoseEstimator> {
  const [{ PoseLandmarker }, model] = await Promise.all([
    import('@mediapipe/tasks-vision'),
    loadModel(assets.model),
  ])
  const fileset = { wasmLoaderPath: assets.wasmLoader, wasmBinaryPath: assets.wasmBinary }
  const create = (delegate: 'GPU' | 'CPU') =>
    PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetBuffer: model, delegate },
      runningMode: 'VIDEO',
      numPoses: 1,
    })
  const landmarker =
    assets.delegate === 'CPU' ? await create('CPU') : await create('GPU').catch(() => create('CPU'))

  return {
    estimate(source, t, width, height) {
      const marks = landmarker.detectForVideo(source, Math.round(t * 1000)).landmarks[0]
      const frame: PoseFrame = { t }
      if (!marks) return frame
      const at = (i: number) =>
        (marks[i].visibility ?? 1) >= VISIBLE
          ? { x: marks[i].x * width, y: marks[i].y * height }
          : undefined
      for (const hand of ['left', 'right'] as const) {
        // The wrist and the knuckles of the little and index finger: their
        // middle is the palm, where a ball is held. Whichever of them are
        // seen will do; a wrist hidden by the ball or a sleeve is no reason
        // to lose the hand.
        const seen = HANDS[hand].map(at).filter((p) => p !== undefined)
        if (seen.length === 0) continue
        frame[hand] = {
          x: seen.reduce((sum, p) => sum + p.x, 0) / seen.length,
          y: seen.reduce((sum, p) => sum + p.y, 0) / seen.length,
        }
      }
      const nose = at(NOSE)
      const ears = EARS.map(at)
      if (nose && ears[0] && ears[1]) {
        const across = Math.hypot(ears[0].x - ears[1].x, ears[0].y - ears[1].y)
        frame.face = { x: nose.x, y: nose.y, r: 0.7 * across }
      }
      return frame
    },
    close: () => landmarker.close(),
  }
}
