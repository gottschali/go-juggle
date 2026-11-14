// Runs the detector's front end (src/features.ts) over raw PCM and writes the
// frames out, for tools/audio-model to train on: the model is trained on
// exactly the features the browser computes.
//
//   pnpm --filter @gojuggle/audio-tracker-core run extract-features in.f32 out.f32 [...]
//
// Each input is 16 kHz mono float32 little-endian samples (what
// `ffmpeg -ac 1 -ar 16000 -f f32le` writes). Each output holds one row of
// N_MELS + 1 float32 per frame: the features, then the onset strength.
//
// Node runs this file as it is (it strips the types), which is why the
// imports it reaches carry their `.ts` extension.

import { readFileSync, writeFileSync } from 'node:fs'
import { FeatureExtractor, N_MELS } from '../src/features.ts'

const args = process.argv.slice(2)
if (args.length === 0 || args.length % 2 !== 0) {
  console.error('usage: extract-features <in.f32> <out.f32> [...]')
  process.exit(2)
}

for (let i = 0; i < args.length; i += 2) {
  const bytes = readFileSync(args[i])
  const pcm = new Float32Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 4))
  const rows: Float32Array[] = []
  const extractor = new FeatureExtractor((frame, onset) => {
    const row = new Float32Array(N_MELS + 1)
    row.set(frame)
    row[N_MELS] = onset
    rows.push(row)
  })
  extractor.push(pcm)
  const out = new Float32Array(rows.length * (N_MELS + 1))
  rows.forEach((row, r) => out.set(row, r * (N_MELS + 1)))
  writeFileSync(args[i + 1], Buffer.from(out.buffer))
}
