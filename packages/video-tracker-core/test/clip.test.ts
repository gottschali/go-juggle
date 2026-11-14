import { spawnSync } from 'node:child_process'
import { it } from 'vitest'
import {
  analyze,
  ballColor,
  findBlobs,
  flightAt,
  medianBackground,
  movingPixels,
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

/** The presentation time of every frame of the clip, seconds. */
function frameTimes(path: string): number[] {
  return spawnSync(
    'ffprobe',
    [
      '-v', 'error', '-select_streams', 'v:0',
      '-show_entries', 'frame=best_effort_timestamp_time', '-of', 'csv=p=0', path,
    ],
    { maxBuffer: 64 * 1024 ** 2 },
  ).stdout.toString().trim().split('\n').map(Number) // prettier-ignore
}

/**
 * The frames of the stretch, each with its real timestamp. Phone clips do
 * not have evenly spaced frames, and a frame counted as a sixtieth of a
 * second when it was not shifts every later position along its path.
 */
function decode(path: string): { frames: Image[]; times: number[] } {
  const size = spawnSync('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path,
  ]).stdout.toString().trim().split(',').map(Number) // prettier-ignore
  const height = 2 * Math.round((size[1] * width) / size[0] / 2)
  const all = frameTimes(path)
  const first = all.findIndex((t) => t >= start)
  const count = all.filter((t) => t >= start && t < start + duration).length
  // Every frame as it is, none dropped or repeated to even out the rate.
  const raw = spawnSync(
    'ffmpeg',
    [
      '-v', 'error', '-i', path, '-fps_mode', 'passthrough',
      '-vf', `select='between(n\\,${first}\\,${first + count - 1})',scale=${width}:${height}`,
      '-pix_fmt', 'rgba', '-f', 'rawvideo', '-',
    ],
    { maxBuffer: 4 * 1024 ** 3 },
  ).stdout // prettier-ignore
  const bytes = width * height * 4
  const frames: Image[] = []
  for (let o = 0; o + bytes <= raw.length; o += bytes) {
    frames.push({ width, height, data: raw.subarray(o, o + bytes) })
  }
  if (frames.length !== count) throw new Error(`decoded ${frames.length} of ${count} frames`)
  return { frames, times: all.slice(first, first + count).map((t) => t - all[first]) }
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
  const { frames, times } = decode(clip!)
  const stride = Math.max(1, Math.floor(frames.length / 25))
  const background = medianBackground(frames.filter((_, k) => k % stride === 0))

  const moving = frames.map((frame) => movingPixels(frame, background))
  const blobs = (color?: Rgb) =>
    moving.map((m, k) => ({
      t: times[k],
      detections: findBlobs(m, { color, chromaTolerance: Number(process.env.CHROMA ?? 0.07) }),
    }))
  const color =
    (process.env.COLOR?.split(',').map(Number) as Rgb | undefined) ?? ballColor(analyze(blobs()))
  const detections = blobs(color)
  const counts = new Map<number, number>()
  for (const f of detections)
    counts.set(f.detections.length, (counts.get(f.detections.length) ?? 0) + 1)
  const radii = detections.flatMap((f) => f.detections.map((d) => d.r!)).sort((a, b) => a - b)
  console.log(
    `${frames.length} frames in ${times[times.length - 1].toFixed(2)} s, colour ${color?.map(Math.round)}, radius ${radii[radii.length >> 1]?.toFixed(1)} px`,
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
  if (process.env.THROWS) {
    for (const thr of result.throws) {
      const f = result.flights[thr.flight]
      console.log(
        `thr ${thr.t.toFixed(3)} ${thr.side[0]} x ${f.x0.toFixed(0)} ball ${thr.ball} air ${(f.tCatch - f.tThrow).toFixed(3)} h ${f.heightM.toFixed(2)} v ${thr.value ?? '?'} ${f.throwSeen ? '' : 'T?'}${f.catchSeen ? '' : 'C?'}`,
      )
    }
  }
  console.log(`sides  ${result.throws.map((t) => t.side[0]).join('')}`)
  console.log(`heights (m) ${result.flights.map((f) => f.heightM.toFixed(2)).join(' ')}`)
  console.log(`rms (px) ${result.flights.map((f) => f.rms.toFixed(1)).join(' ')}`)

  if (process.env.DEBUGT) {
    // How far each frame's nearest detection is from the parabola of the
    // flight thrown nearest DEBUGT, to see why a flight ends where it does.
    const at = Number(process.env.DEBUGT)
    const flight = result.flights.reduce((a, b) =>
      Math.abs(b.tThrow - at) < Math.abs(a.tThrow - at) ? b : a,
    )
    const line = detections
      .filter((f) => f.t > flight.tThrow - 0.1 && f.t < flight.tThrow + 1.5)
      .map((f) => {
        const p = flightAt(flight, f.t)
        const r = Math.min(...f.detections.map((d) => Math.hypot(d.x - p.x, d.y - p.y)), 99)
        return `${f.t.toFixed(2)}:${r.toFixed(0)}`
      })
    console.log(`dbg ${flight.tThrow.toFixed(3)}-${flight.tCatch.toFixed(3)} ${line.join(' ')}`)
  }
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
