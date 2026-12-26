import { animatorPropColors, patternImageColors } from '../colors'
import { loopSeconds, orbitPaths, sampleFrame } from './patternPreview'
import { HAND_HALF_WIDTH, type PreviewModel } from './previewModel'

// A still of a pattern, for a share to attach (#103): the card preview's
// model (patternPreview), frozen where its balls are furthest apart, over its orbits drawn
// faintly, with the notation and name under it. Built as an SVG string and
// rasterized in the browser, so it needs no server and no three.js: the
// model is the one the page's preview already built.

/** The image's width in pixels; the pattern takes a square of it. */
const WIDTH = 600
const PAD = 36
// The text under the pattern: the label's size and the gap above it, the
// sublabel's size and line.
const LABEL_PX = 56
const LABEL_GAP = 12
const SUBLABEL_PX = 28
const SUBLABEL_LINE = 40
// The orbits' stroke, in ball radii, and how much they show.
const ORBIT_WIDTH = 0.22
const ORBIT_OPACITY = 0.35
// Moments per beat tried when looking for the still.
const STILL_SAMPLES_PER_BEAT = 4
const FONT = 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif'

export interface PatternImageText {
  /** The large line under the pattern, usually its notation. */
  label?: string
  /** A smaller line under that, e.g. the pattern's name. */
  sublabel?: string
}

const escapeXml = (s: string) =>
  s.replace(
    /[<>&'"]/g,
    (c) => `&${{ '<': 'lt', '>': 'gt', '&': 'amp', "'": 'apos', '"': 'quot' }[c]};`,
  )

const fmt = (n: number) => n.toFixed(1)

const propColor = (orbit: number) => animatorPropColors[orbit % animatorPropColors.length]

/**
 * The moment of the loop (seconds) the still shows: where the closest two
 * balls are furthest apart, so none hides behind another or in a hand.
 */
export function stillSeconds(model: PreviewModel): number {
  const n = model.orbits.length
  const frame = new Float64Array(2 * (n + 2))
  const steps = Math.ceil(model.sim.loop.len * STILL_SAMPLES_PER_BEAT)
  let best = 0
  let bestGap = -1
  for (let k = 0; k < steps; k++) {
    const t = (k / steps) * loopSeconds(model)
    sampleFrame(model, t, frame)
    let gap = Infinity
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        gap = Math.min(
          gap,
          Math.hypot(frame[2 * i] - frame[2 * j], frame[2 * i + 1] - frame[2 * j + 1]),
        )
      }
    }
    if (gap > bestGap) {
      bestGap = gap
      best = t
    }
  }
  return best
}

/** The image's size in pixels for the given text. */
export function patternImageSize({ label, sublabel }: PatternImageText) {
  const text = (label ? LABEL_GAP + LABEL_PX : 0) + (sublabel ? SUBLABEL_LINE : 0)
  return { width: WIDTH, height: WIDTH + text + (text ? PAD / 2 : 0) }
}

/** The still as a standalone SVG document, its colors literal (no CSS variables). */
export function patternImageSvg(model: PreviewModel, text: PatternImageText = {}): string {
  const { width, height } = patternImageSize(text)
  const { view, ballR, orbits } = model
  const frame = new Float64Array(2 * (orbits.length + 2))
  sampleFrame(model, stillSeconds(model), frame)

  const firstOfOrbit = [...new Set(orbits)]
  const paths = orbitPaths(model).map(
    (pts, k) =>
      `<path d="M${pts.map(([x, y]) => `${fmt(x)} ${fmt(y)}`).join('L')}" stroke="${propColor(
        firstOfOrbit[k],
      )}"/>`,
  )
  // A hand is a short bar under the ball it holds, as in PatternPreview.
  const w = ballR * HAND_HALF_WIDTH
  const hands = [0, 1].map((h) => {
    const x = frame[2 * (orbits.length + h)]
    const y = fmt(frame[2 * (orbits.length + h) + 1] + ballR * 1.1)
    return `<line x1="${fmt(x - w)}" x2="${fmt(x + w)}" y1="${y}" y2="${y}"/>`
  })
  const balls = orbits.map(
    (orbit, i) =>
      `<circle cx="${fmt(frame[2 * i])}" cy="${fmt(frame[2 * i + 1])}" r="${fmt(ballR)}" fill="${propColor(orbit)}"/>`,
  )

  const square = width - 2 * PAD
  const lines: string[] = []
  let y = PAD + square
  if (text.label) {
    y += LABEL_GAP + LABEL_PX
    lines.push(
      `<text x="${width / 2}" y="${y}" font-size="${LABEL_PX}" font-weight="700" fill="${patternImageColors.text}">${escapeXml(text.label)}</text>`,
    )
  }
  if (text.sublabel) {
    y += SUBLABEL_LINE
    lines.push(
      `<text x="${width / 2}" y="${y}" font-size="${SUBLABEL_PX}" fill="${patternImageColors.dimmed}">${escapeXml(text.sublabel)}</text>`,
    )
  }

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect width="${width}" height="${height}" fill="${patternImageColors.background}"/>`,
    `<svg x="${PAD}" y="${PAD}" width="${square}" height="${square}" viewBox="${fmt(view.x)} ${fmt(view.y)} ${fmt(view.size)} ${fmt(view.size)}">`,
    `<g fill="none" stroke-width="${fmt(ballR * ORBIT_WIDTH)}" stroke-opacity="${ORBIT_OPACITY}" stroke-linejoin="round">${paths.join('')}</g>`,
    `<g stroke="${patternImageColors.hand}" stroke-width="${fmt(ballR * 0.6)}" stroke-linecap="round">${hands.join('')}</g>`,
    ...balls,
    '</svg>',
    `<g font-family="${FONT}" text-anchor="middle">${lines.join('')}</g>`,
    '</svg>',
  ].join('')
}

/** Rasterizes an SVG document to a PNG: what share targets (chat apps) show inline. */
export async function svgToPng(svg: string, width: number, height: number): Promise<Blob> {
  const img = new Image(width, height)
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  await img.decode()
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d')!.drawImage(img, 0, 0, width, height)
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('could not encode the image'))),
      'image/png',
    ),
  )
}

/** The still as a PNG file named for the pattern, ready for `navigator.share({ files })`. */
export async function patternImageFile(
  model: PreviewModel,
  text: PatternImageText,
  name: string,
): Promise<File> {
  const { width, height } = patternImageSize(text)
  const png = await svgToPng(patternImageSvg(model, text), width, height)
  const safe = name.replace(/[^\w.-]+/g, '_') || 'pattern'
  return new File([png], `siteswap-${safe}.png`, { type: 'image/png' })
}
