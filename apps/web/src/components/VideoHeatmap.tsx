import { useEffect, useMemo, useRef } from 'react'
import { Stack, Text } from '@mantine/core'
import type { VideoAnalysis } from '@gojuggle/video-tracker-react'
import { flightDensity } from '../lib/flightDensity'
import classes from './VideoTrackerPanel.module.css'
import { useTranslation } from 'react-i18next'

/** Pixels of the analysed picture to a cell. */
const CELL = 6

/**
 * Where the balls went in the whole clip, every flight laid over the others
 * on the shape of the picture: the darker, the more often a ball was there.
 * Shows at a glance how steady the pattern's columns and the hands' places are.
 */
export function VideoHeatmap({ result }: { result: VideoAnalysis }) {
  const { t } = useTranslation()
  const canvas = useRef<HTMLCanvasElement>(null)
  const density = useMemo(
    () => flightDensity(result.analysis.flights, result.width, result.height, CELL),
    [result],
  )
  useEffect(() => {
    const el = canvas.current
    const ctx = el?.getContext('2d')
    if (!el || !ctx || density.max === 0) return
    el.width = density.columns
    el.height = density.rows
    ctx.clearRect(0, 0, el.width, el.height)
    // The text colour, so that the map follows the theme.
    ctx.fillStyle = getComputedStyle(el).color
    for (let at = 0; at < density.counts.length; at++) {
      if (density.counts[at] === 0) continue
      // Square root: a few passes show, and the busiest places do not swallow the rest.
      ctx.globalAlpha = Math.sqrt(density.counts[at] / density.max)
      ctx.fillRect(at % density.columns, Math.floor(at / density.columns), 1, 1)
    }
  }, [density])
  if (density.max === 0) return null
  return (
    <Stack gap="xs">
      <Text fw={500}>{t('video.whereTheBallsWent', 'Where the balls went')}</Text>
      <canvas
        ref={canvas}
        className={classes.heatmap}
        style={{ aspectRatio: `${result.width} / ${result.height}` }}
        role="img"
        aria-label={t(
          'video.heatmapOfWhereTheBallsWereOverAllThe',
          'Heatmap of where the balls were, over all the flights',
        )}
      />
    </Stack>
  )
}
