import { useMemo, useState } from 'react'
import { Slider, Stack, Text } from '@mantine/core'
import type { Analysis } from '@gojuggle/video-tracker-core'
import { allThrows, beatValues } from '../lib/beatValues'
import { draftLadder } from '../lib/ladderDraft'
import { SiteswapDiagram } from './SiteswapDiagram'
import { useTranslation } from 'react-i18next'

/** How many beats are drawn at once: more than that stops being readable. */
const WINDOW = 24

/**
 * The idealised view of what the tracker saw: the throws on an even beat, as
 * the ladder diagram of the siteswap pages draws them, whatever the timing of
 * the real juggling was, with the 1s and 2s read off the beat. Beats with no
 * throw read are empty. For a clip with more beats than fit, a slider moves
 * the window.
 */
export function VideoIdealLadder({ analysis }: { analysis: Pick<Analysis, 'throws' | 'unseen'> }) {
  const { t } = useTranslation()
  const { first, values } = useMemo(() => beatValues(allThrows(analysis)), [analysis])
  const [from, setFrom] = useState(0)
  const start = Math.min(from, Math.max(0, values.length - WINDOW))
  const shown = values.slice(start, start + WINDOW)
  const model = useMemo(
    () => (shown.some((v) => v > 0) ? draftLadder(shown) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the slice is rebuilt on every render
    [values, start],
  )
  if (!model) return null
  return (
    <Stack gap="xs">
      <Text fw={500}>{t('video.idealLadder.throwsEvenBeat')}</Text>
      <SiteswapDiagram
        model={model}
        firstBeat={first + start}
        label={t('video.idealLadder.throwsTrackerSaw')}
      />
      {values.length > WINDOW && (
        <Slider
          min={0}
          max={values.length - WINDOW}
          value={start}
          onChange={setFrom}
          label={(v) => t('video.idealLadder.beatVal', { val: first + v })}
          aria-label={t('video.idealLadder.firstBeatShown')}
        />
      )}
      <Text size="xs" c="dimmed">
        {t('video.idealLadder.trackersValuesPlaced')}
      </Text>
    </Stack>
  )
}
