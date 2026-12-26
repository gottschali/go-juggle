import { answerBuild, type BuildRequest } from './buildPreview'

// Builds previews off the main thread: each takes a phone some 100 ms, and a
// page of cards has many.
self.onmessage = ({ data }: MessageEvent<BuildRequest>) => self.postMessage(answerBuild(data))
