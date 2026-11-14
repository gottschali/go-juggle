import { spawnSync } from 'node:child_process'
import { it } from 'vitest'
import {
  analyze,
  ballColor,
  detectBalls,
  flightAt,
  keepColor,
  medianBackground,
  type Image,
  type Rgb,
} from '../src'

// A bench for tuning on a real clip, not a test: it runs only when CLIP
// names a video file, decodes it with ffmpeg, detects and tracks the balls,
// prints what came out and writes a picture of it.
//
//   CLIP=~/Videos/clip.mp4 OUT=/tmp/out.png pnpm exec vitest run test/clip.test.ts
//
// START and DUR (seconds) pick the stretch, WIDTH the analysis resolution,
// COLOR=r,g,b skips the automatic ball colour.

const clip = process.env.CLIP
const start = Number(process.env.START ?? 0)
const duration = Number(process.env.DUR ?? 6)
const width = Number(process.env.WIDTH ?? 540)

function probe(path: string): { fps: number; w: number; h: number } {
  const out = spawnSync('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=width,height,avg_frame_rate', '-of', 'csv=p=0', path,
  ]).stdout.toString().trim().split(',') // prettier-ignore
  const [num, den] = out[2].split('/').map(Number)
  return { w: Number(out[0]), h: Number(out[1]), fps: num / den }
}

function decode(path: string): { frames: Image[]; fps: number } {
  const { fps, w, h } = probe(path)
  const height = 2 * Math.round((h * width) / w / 2)
  const raw = spawnSync(
    'ffmpeg',
    [
      '-v', 'error', '-ss', String(start), '-t', String(duration), '-i', path,
      '-vf', `scale=${width}:${height}`, '-pix_fmt', 'rgba', '-f', 'rawvideo', '-',
    ],
    { maxBuffer: 4 * 1024 ** 3 },
  ).stdout // prettier-ignore
  const size = width * height * 4
  const frames: Image[] = []
  for (let o = 0; o + size <= raw.length; o += size) {
    frames.push({ width, height, data: raw.subarray(o, o + size) })
  }
  return { frames, fps }
}

function dot(image: Image, x: number, y: number, color: Rgb, radius = 1): void {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const px = Math.round(x) + dx
      const py = Math.round(y) + dy
      if (px < 0 || py < 0 || px >= image.width || py >= image.height) continue
      image.data.set(color, (py * image.width + px) * 4)
    }
  }
}

it.skipIf(!clip)('tracks a real clip', { timeout: 600_000 }, () => {
  const { frames, fps } = decode(clip!)
  const stride = Math.max(1, Math.floor(frames.length / 25))
  const background = medianBackground(frames.filter((_, k) => k % stride === 0))

  const loose = frames.map((frame, k) => ({
    t: k / fps,
    detections: detectBalls(frame, { background }),
  }))
  const color =
    (process.env.COLOR?.split(',').map(Number) as Rgb | undefined) ?? ballColor(analyze(loose))
  const detections = color ? keepColor(loose, color) : loose
  const counts = new Map<number, number>()
  for (const f of detections)
    counts.set(f.detections.length, (counts.get(f.detections.length) ?? 0) + 1)
  const radii = detections.flatMap((f) => f.detections.map((d) => d.r!)).sort((a, b) => a - b)
  console.log(
    `${frames.length} frames at ${fps.toFixed(2)} fps, colour ${color?.map(Math.round)}, radius ${radii[radii.length >> 1]?.toFixed(1)} px`,
  )
  console.log(
    `detections per frame: ${[...counts]
      .sort((a, b) => a[0] - b[0])
      .map(([n, c]) => `${n}:${c}`)
      .join(' ')}`,
  )

  const result = analyze(detections)
  console.log(
    `balls ${result.balls}, tracks ${result.tracks.length}, falls only ${result.flights.filter((f) => f.heightM < 0.03).length}, flights ${result.flights.length}, gravity ${result.gravityPx.toFixed(0)} px/s^2 (${result.pxPerMetre.toFixed(0)} px/m), beat ${result.beatSec?.toFixed(3)} s`,
  )
  console.log(`values ${result.throws.map((t) => t.value ?? '?').join('')}`)
  console.log(`sides  ${result.throws.map((t) => t.side[0]).join('')}`)
  console.log(`heights (m) ${result.flights.map((f) => f.heightM.toFixed(2)).join(' ')}`)
  console.log(`rms (px) ${result.flights.map((f) => f.rms.toFixed(1)).join(' ')}`)

  if (process.env.OUT) {
    const canvas: Image = { ...background, data: new Uint8ClampedArray(background.data) }
    for (const f of detections) for (const d of f.detections) dot(canvas, d.x, d.y, [255, 255, 0])
    const palette: Rgb[] = [[255, 0, 0], [0, 255, 0], [0, 128, 255], [255, 0, 255], [0, 255, 255], [255, 128, 0]] // prettier-ignore
    for (const flight of result.flights) {
      for (let t = flight.tThrow; t <= flight.tCatch; t += 0.002) {
        const p = flightAt(flight, t)
        dot(canvas, p.x, p.y, palette[flight.ball % palette.length], 0)
      }
    }
    spawnSync(
      'ffmpeg',
      ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${canvas.width}x${canvas.height}`, '-i', '-', process.env.OUT],
      { input: canvas.data },
    ) // prettier-ignore
  }
})
