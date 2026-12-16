import { animatorPropColors, patternImageColors } from '../colors'
import {
  HAND_HALF_WIDTH,
  loopSeconds,
  orbitPaths,
  sampleFrame,
  type PreviewModel,
} from './patternPreview'
import i18next from 'i18next'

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
  const paths = orbitPaths(model).map((pts, k) =>
    i18next.t('shared.pathDmPtsStrokePropColor', '<path d="M{{pts}}" stroke="{{propColor}}"/>', {
      pts: pts.map(([x, y]) => `${fmt(x)} ${fmt(y)}`).join('L'),
      propColor: propColor(firstOfOrbit[k]),
    }),
  )
  // A hand is a short bar under the ball it holds, as in PatternPreview.
  const w = ballR * HAND_HALF_WIDTH
  const hands = [0, 1].map((h) => {
    const x = frame[2 * (orbits.length + h)]
    const y = fmt(frame[2 * (orbits.length + h) + 1] + ballR * 1.1)
    return i18next.t(
      'shared.lineX1ValX2Val2Y1YY2Y',
      '<line x1="{{val}}" x2="{{val2}}" y1="{{y}}" y2="{{y}}"/>',
      { val: fmt(x - w), val2: fmt(x + w), y },
    )
  })
  const balls = orbits.map((orbit, i) =>
    i18next.t(
      'shared.circleCxValCyVal2RBallRFillPropColor',
      '<circle cx="{{val}}" cy="{{val2}}" r="{{ballR}}" fill="{{propColor}}"/>',
      {
        val: fmt(frame[2 * i]),
        val2: fmt(frame[2 * i + 1]),
        ballR: fmt(ballR),
        propColor: propColor(orbit),
      },
    ),
  )

  const square = width - 2 * PAD
  const lines: string[] = []
  let y = PAD + square
  if (text.label) {
    y += LABEL_GAP + LABEL_PX
    lines.push(
      i18next.t(
        'shared.textXValYFontsizeLabelPxFontweight700',
        '<text x="{{val}}" y="{{y}}" font-size="{{LABEL_PX}}" font-weight="700" fill="{{text}}">{{escapeXml}}</text>',
        {
          val: width / 2,
          y,
          LABEL_PX,
          text: patternImageColors.text,
          escapeXml: escapeXml(text.label),
        },
      ),
    )
  }
  if (text.sublabel) {
    y += SUBLABEL_LINE
    lines.push(
      i18next.t(
        'shared.textXValYFontsizeSublabelPxFillDimmed',
        '<text x="{{val}}" y="{{y}}" font-size="{{SUBLABEL_PX}}" fill="{{dimmed}}">{{escapeXml}}</text>',
        {
          val: width / 2,
          y,
          SUBLABEL_PX,
          dimmed: patternImageColors.dimmed,
          escapeXml: escapeXml(text.sublabel),
        },
      ),
    )
  }

  return [
    i18next.t(
      'shared.svgXmlnshttpwwww3org2000svgWidthHeight',
      '<svg xmlns="http://www.w3.org/2000/svg" width="{{width}}" height="{{height}}" viewBox="0 0 {{width}} {{height}}">',
      { width, height },
    ),
    i18next.t(
      'shared.rectWidthHeightFillBackground',
      '<rect width="{{width}}" height="{{height}}" fill="{{background}}"/>',
      { width, height, background: patternImageColors.background },
    ),
    i18next.t(
      'shared.svgXPadYPadWidthSquareHeightSquare',
      '<svg x="{{PAD}}" y="{{PAD}}" width="{{square}}" height="{{square}}" viewBox="{{x}} {{y}} {{size}} {{size}}">',
      { PAD, square, x: fmt(view.x), y: fmt(view.y), size: fmt(view.size) },
    ),
    i18next.t(
      'shared.gFillnoneStrokewidthValStrokeopacity',
      '<g fill="none" stroke-width="{{val}}" stroke-opacity="{{ORBIT_OPACITY}}" stroke-linejoin="round">{{paths}}</g>',
      { val: fmt(ballR * ORBIT_WIDTH), ORBIT_OPACITY, paths: paths.join('') },
    ),
    i18next.t(
      'shared.gStrokeHandStrokewidthVal',
      '<g stroke="{{hand}}" stroke-width="{{val}}" stroke-linecap="round">{{hands}}</g>',
      { hand: patternImageColors.hand, val: fmt(ballR * 0.6), hands: hands.join('') },
    ),
    ...balls,
    '</svg>',
    i18next.t(
      'shared.gFontfamilyFontTextanchormiddleLinesG',
      '<g font-family="{{FONT}}" text-anchor="middle">{{lines}}</g>',
      { FONT, lines: lines.join('') },
    ),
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
