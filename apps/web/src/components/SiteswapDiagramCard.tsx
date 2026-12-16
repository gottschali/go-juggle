import { capitalizeFirst } from '../lib/translationText'
import { Button, SegmentedControl, Stack, Text } from '@mantine/core'
import { useElementSize } from '@mantine/hooks'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { fetchLadderText, siteswapQueries, type LadderRepeat } from '../api/siteswap'
import { CopyIcon } from '../icons'
import { BEAT_WIDTH, MARGIN, type DiagramHands } from '../lib/ladderLayout'
import { notifyFailure } from '../lib/notify'
import { CornerSettingsPopover } from './CornerSettingsPopover'
import { JugglingLoader } from './JugglingLoader'
import { SiteswapDiagram, type DiagramColorBy, type DiagramShape } from './SiteswapDiagram'
import { useTranslation } from 'react-i18next'

type Length = 'period' | 'twice' | 'full' | 'endless'

const LENGTHS: Record<Exclude<Length, 'endless'>, LadderRepeat> = {
  period: 'period',
  twice: 2,
  full: 'full',
}

/** How many beats fill a row of this width, for an endless diagram. */
const beatsAcross = (width: number) =>
  Math.min(60, Math.max(8, Math.floor((width - 2 * MARGIN) / BEAT_WIDTH) + 1))

/**
 * A valid pattern's diagram with the controls for what it shows: a line or a
 * circle, the hands (a single axis or a ladder), how long (a period, two, the
 * full period until every prop is back in its hand, or endless: as wide as the
 * space, with throws coming in from the left and going on to the right) and what
 * the throws are coloured by, and a button to copy it as text. It asks the library for the ladder; use
 * SiteswapDiagram to draw one you already have, or a draft from throw heights.
 */
export function SiteswapDiagramCard({ pattern }: { pattern: string }) {
  const { t } = useTranslation()
  const [shape, setShape] = useState<DiagramShape>('line')
  const [hands, setHands] = useState<DiagramHands>(2)
  const [length, setLength] = useState<Length>('period')
  const [colorBy, setColorBy] = useState<DiagramColorBy>('orbit')
  const [copied, setCopied] = useState(false)

  const { ref, width } = useElementSize()
  // a circle goes once round, so it needs a whole round of the hands, and cannot be endless
  const shown: Length = shape === 'circle' && length === 'endless' ? 'period' : length
  const repeat: LadderRepeat =
    shown === 'endless'
      ? { beats: beatsAcross(width) }
      : shape === 'circle' && hands === 2 && shown === 'period'
        ? 'span'
        : LENGTHS[shown]
  const query = useQuery({
    ...siteswapQueries.ladder(pattern, repeat),
    placeholderData: keepPreviousData,
  })

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(await fetchLadderText(pattern, repeat, { hands }))
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch (err) {
      void notifyFailure(err, t('ui.couldNotCopyTheDiagram', 'Could not copy the diagram'))
    }
  }

  return (
    <Stack gap="xs">
      <CornerSettingsPopover
        label={t('ui.diagramSettings', 'Diagram settings')}
        settings={
          <Stack gap="xs">
            <SegmentedControl
              aria-label={t('ui.shape', 'Shape')}
              value={shape}
              onChange={(v) => setShape(v as DiagramShape)}
              data={[
                { value: 'line', label: t('shared.line', 'Line') },
                { value: 'circle', label: capitalizeFirst(t('shared.circle', 'Circle')) },
              ]}
              size="xs"
            />
            <SegmentedControl
              aria-label={t('ui.rows', 'Rows')}
              value={String(hands)}
              onChange={(v) => setHands(Number(v) as DiagramHands)}
              data={[
                { value: '2', label: t('ui.ladder', 'Ladder') },
                { value: '1', label: t('ui.axis', 'Axis') },
              ]}
              size="xs"
            />
            <Stack gap={4}>
              <Text size="xs" c="dimmed">
                {t('shared.show', 'Show')}
              </Text>
              <SegmentedControl
                aria-label={t('ui.length', 'Length')}
                value={shown}
                onChange={(v) => setLength(v as Length)}
                data={[
                  { value: 'period', label: t('shared.period', 'Period') },
                  { value: 'twice', label: t('ui.twice', 'Twice') },
                  { value: 'full', label: t('shared.fullPeriod', 'Full period') },
                  ...(shape === 'line'
                    ? [{ value: 'endless', label: t('ui.endless', 'Endless') }]
                    : []),
                ]}
                size="xs"
              />
            </Stack>
            <Stack gap={4}>
              <Text size="xs" c="dimmed">
                {t('ui.colorBy', 'Color by')}
              </Text>
              <SegmentedControl
                aria-label={t('ui.colorBy', 'Color by')}
                value={colorBy}
                onChange={(v) => setColorBy(v as DiagramColorBy)}
                data={[
                  { value: 'orbit', label: capitalizeFirst(t('shared.orbit', 'Orbit')) },
                  { value: 'prop', label: t('shared.prop', 'Prop') },
                  { value: 'height', label: t('shared.height', 'Height') },
                ]}
                size="xs"
              />
            </Stack>
            <Button size="xs" variant="default" leftSection={<CopyIcon size={14} />} onClick={copy}>
              {copied ? t('shared.copied', 'Copied') : t('ui.copyAsText', 'Copy as text')}
            </Button>
          </Stack>
        }
      >
        {query.data ? (
          <div ref={ref}>
            <SiteswapDiagram
              model={query.data}
              shape={shape}
              hands={hands}
              colorBy={colorBy}
              endless={shown === 'endless'}
            />
          </div>
        ) : query.isError ? (
          <Text size="sm" c="dimmed">
            {t(
              'ui.theDiagramCouldNotBeDrawnMessage',
              'The diagram could not be drawn: {{message}}',
              {
                message: query.error.message,
              },
            )}
          </Text>
        ) : (
          <JugglingLoader message={t('ui.drawingTheDiagram', 'Drawing the diagram')} />
        )}
      </CornerSettingsPopover>
      {query.data && shown === 'full' ? (
        <Text size="xs" c="dimmed" ta="center">
          {t(
            'ui.theFullPeriodIsFullPeriodBeatsAfterThat',
            'The full period is {{full_period}} beats: after that every prop is back in the hand it started in.',
            { full_period: query.data.full_period },
          )}
        </Text>
      ) : null}
    </Stack>
  )
}
