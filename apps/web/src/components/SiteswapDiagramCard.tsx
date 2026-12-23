import { capitalizeFirst, failedText } from '../lib/translationText'
import { Button, SegmentedControl, Stack, Text, Title } from '@mantine/core'
import { useElementSize } from '@mantine/hooks'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { fetchLadderText, siteswapQueries, type LadderRepeat } from '../api/siteswap'
import { CopyIcon } from '../icons'
import { BEAT_WIDTH, MARGIN, type DiagramHands } from '../lib/ladderLayout'
import { CAUSAL_BEAT_WIDTH } from '../lib/causalLayout'
import { notifyFailure } from '../lib/notify'
import { CornerSettingsPopover } from './CornerSettingsPopover'
import { JugglingLoader } from './JugglingLoader'
import { SiteswapDiagram, type DiagramColorBy, type DiagramShape } from './SiteswapDiagram'
import { CausalDiagram } from './CausalDiagram'
import { useDiagramKind, type DiagramKind } from '../hooks/useDiagramKind'
import { useTranslation } from 'react-i18next'
import { noun } from '../lib/noun'

type Length = 'period' | 'twice' | 'full' | 'endless'

const LENGTHS: Record<Exclude<Length, 'endless'>, LadderRepeat> = {
  period: 'period',
  twice: 2,
  full: 'full',
}

/** How many beats fill a row of this width, for an endless diagram. */
const beatsAcross = (width: number, beatWidth: number) =>
  Math.min(60, Math.max(8, Math.floor((width - 2 * MARGIN) / beatWidth) + 1))

/**
 * A valid pattern's diagram with the controls for what it shows: a ladder,
 * where each throw lands, or a causal diagram, which throw each one causes
 * (the last one picked in this browser, for passing and solo patterns
 * apart: at first causal for passing, else the ladder); for a ladder a line or a circle, the hands (a single axis or a ladder), how long (a period, two, the
 * full period until every prop is back in its hand, or endless: as wide as the
 * space, with throws coming in from the left and going on to the right) and what
 * the throws are coloured by, and a button to copy it as text. It asks the library for the ladder; use
 * SiteswapDiagram to draw one you already have, or a draft from throw heights.
 */
export function SiteswapDiagramCard({
  pattern,
  kind: pinned,
  withTitle = false,
}: {
  pattern: string
  /** Always this diagram, with no switch to the other: for a page that explains one of them. */
  kind?: DiagramKind
  /** Head it with the name of the diagram shown. */
  withTitle?: boolean
}) {
  const { t } = useTranslation()
  const [chosenShape, setShape] = useState<DiagramShape>('line')
  const [hands, setHands] = useState<DiagramHands>(2)
  const [length, setLength] = useState<Length>('period')
  const [colorBy, setColorBy] = useState<DiagramColorBy>('orbit')
  const [copied, setCopied] = useState(false)

  const { ref, width } = useElementSize()
  // the period's ladder says how many jugglers there are, for the default
  // diagram; the default length asks for the same, so it costs nothing more
  const period = useQuery({
    ...siteswapQueries.ladder(pattern, 'period'),
    placeholderData: keepPreviousData,
  })
  const [remembered, setKind] = useDiagramKind((period.data?.jugglers ?? 1) > 1)
  const kind = pinned ?? remembered
  // a causal diagram is always a line
  const shape: DiagramShape = kind === 'causal' ? 'line' : chosenShape
  // a circle goes once round, so it needs a whole round of the hands, and cannot be endless
  const shown: Length = shape === 'circle' && length === 'endless' ? 'period' : length
  const repeat: LadderRepeat =
    shown === 'endless'
      ? { beats: beatsAcross(width, kind === 'causal' ? CAUSAL_BEAT_WIDTH : BEAT_WIDTH) }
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
      void notifyFailure(err, failedText('copy', t('siteswap.diagram.theDiagram')))
    }
  }

  return (
    <Stack gap="xs">
      {withTitle ? (
        <Title order={5}>
          {kind === 'causal' ? t('siteswap.info.causalDiagram') : t('siteswap.info.ladderDiagram')}
        </Title>
      ) : null}
      <CornerSettingsPopover
        label={t('siteswap.diagram.settings')}
        settings={
          <Stack gap="xs">
            {pinned ? null : (
              <SegmentedControl
                aria-label={t('siteswap.diagram.kind')}
                value={kind}
                onChange={(v) => setKind(v as DiagramKind)}
                data={[
                  { value: 'ladder', label: t('siteswap.diagram.ladder') },
                  { value: 'causal', label: t('siteswap.diagram.causal') },
                ]}
                size="xs"
              />
            )}
            {kind === 'ladder' ? (
              <>
                <SegmentedControl
                  aria-label={t('siteswap.diagram.shape')}
                  value={shape}
                  onChange={(v) => setShape(v as DiagramShape)}
                  data={[
                    { value: 'line', label: t('common.line') },
                    { value: 'circle', label: capitalizeFirst(t('common.circle')) },
                  ]}
                  size="xs"
                />
                <SegmentedControl
                  aria-label={t('siteswap.diagram.rows')}
                  value={String(hands)}
                  onChange={(v) => setHands(Number(v) as DiagramHands)}
                  data={[
                    { value: '2', label: t('siteswap.diagram.hands') },
                    { value: '1', label: t('siteswap.diagram.axis') },
                  ]}
                  size="xs"
                />
              </>
            ) : null}
            <Stack gap={4}>
              <Text size="xs" c="dimmed">
                {t('common.show')}
              </Text>
              <SegmentedControl
                aria-label={t('siteswap.diagram.length')}
                value={shown}
                onChange={(v) => setLength(v as Length)}
                data={[
                  { value: 'period', label: t('common.period') },
                  { value: 'twice', label: t('siteswap.diagram.twice') },
                  { value: 'full', label: t('siteswap.fullPeriod') },
                  ...(shape === 'line'
                    ? [{ value: 'endless', label: t('siteswap.diagram.endless') }]
                    : []),
                ]}
                size="xs"
              />
            </Stack>
            <Stack gap={4}>
              <Text size="xs" c="dimmed">
                {t('siteswap.diagram.color')}
              </Text>
              <SegmentedControl
                aria-label={t('siteswap.diagram.color')}
                value={colorBy}
                onChange={(v) => setColorBy(v as DiagramColorBy)}
                data={[
                  { value: 'orbit', label: capitalizeFirst(noun('orbit', 1, 'title')) },
                  { value: 'prop', label: noun('prop', 1, 'title') },
                  { value: 'height', label: noun('height', 1, 'title') },
                ]}
                size="xs"
              />
            </Stack>
            {kind === 'ladder' ? (
              <Button
                size="xs"
                variant="default"
                leftSection={<CopyIcon size={14} />}
                onClick={copy}
              >
                {copied ? t('common.copied') : t('siteswap.diagram.copyText')}
              </Button>
            ) : null}
          </Stack>
        }
      >
        {query.data ? (
          <div ref={ref}>
            {kind === 'causal' ? (
              <CausalDiagram model={query.data} colorBy={colorBy} endless={shown === 'endless'} />
            ) : (
              <SiteswapDiagram
                model={query.data}
                shape={shape}
                hands={hands}
                colorBy={colorBy}
                endless={shown === 'endless'}
              />
            )}
          </div>
        ) : query.isError ? (
          <Text size="sm" c="dimmed">
            {t('siteswap.diagram.notDrawn', {
              message: query.error.message,
            })}
          </Text>
        ) : (
          <JugglingLoader message={t('siteswap.drawingDiagram')} />
        )}
      </CornerSettingsPopover>
      {query.data && shown === 'full' ? (
        <Text size="xs" c="dimmed" ta="center">
          {t('siteswap.diagram.fullPeriodBeats', { full_period: query.data.full_period })}
        </Text>
      ) : null}
    </Stack>
  )
}
