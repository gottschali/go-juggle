import type { PoseAssets } from '@gojuggle/video-tracker-react'
import poseWasmLoader from '@mediapipe/tasks-vision/vision_wasm_internal.js?url'
import poseWasmBinary from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url'

// ?hands=gpu or ?hands=cpu says what the pose model computes on, to compare.
const HANDS_ON = new URLSearchParams(window.location.search).get('hands')

/**
 * The pose model that finds the juggler's hands and head. Its runtime is
 * bundled with the app, as files only the video app asks for; the model
 * itself comes from MediaPipe's own storage the first time and is cached.
 */
export const POSE: PoseAssets = {
  delegate: HANDS_ON === 'gpu' ? 'GPU' : HANDS_ON === 'cpu' ? 'CPU' : undefined,
  wasmLoader: poseWasmLoader,
  wasmBinary: poseWasmBinary,
  model:
    'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task',
}
