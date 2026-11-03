import { Button, SegmentedControl, Stack, Text } from '@mantine/core'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { fetchLadderText, siteswapQueries, type LadderRepeat } from '../api/siteswap'
import { CopyIcon } from '../icons'
import type { DiagramHands } from '../lib/ladderLayout'
import { notifyFailure } from '../lib/notify'
import { CornerSettingsPopover } from './CornerSettingsPopover'
import { JugglingLoader } from './JugglingLoader'
import { SiteswapDiagram, type DiagramColorBy } from './SiteswapDiagram'

type Length = 'period' | 'twice' | 'full'

const LENGTHS: Record<Length, LadderRepeat> = { period: 'period', twice: 2, full: 'full' }

/**
 * A valid pattern's diagram with the controls for what it shows: the hands (a
 * single axis or a ladder), how long (a period, two, or the full period until
 * every prop is back in its hand) and what the throws are coloured by, and a
 * button to copy it as text. It asks the library for the ladder; use
 * SiteswapDiagram to draw one you already have, or a draft from throw heights.
 */
export function SiteswapDiagramCard({ pattern }: { pattern: string }) {
  const [hands, setHands] = useState<DiagramHands>(2)
  const [length, setLength] = useState<Length>('period')
  const [colorBy, setColorBy] = useState<DiagramColorBy>('orbit')
  const [copied, setCopied] = useState(false)

  const repeat = LENGTHS[length]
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
      void notifyFailure(err, 'Could not copy the diagram')
    }
  }

  return (
    <Stack gap="xs">
      <CornerSettingsPopover
        label="Diagram settings"
        settings={
          <Stack gap="xs">
            <SegmentedControl
              aria-label="Rows"
              value={String(hands)}
              onChange={(v) => setHands(Number(v) as DiagramHands)}
              data={[
                { value: '2', label: 'Ladder' },
                { value: '1', label: 'Axis' },
              ]}
              size="xs"
            />
            <Stack gap={4}>
              <Text size="xs" c="dimmed">
                Show
              </Text>
              <SegmentedControl
                aria-label="Length"
                value={length}
                onChange={(v) => setLength(v as Length)}
                data={[
                  { value: 'period', label: 'Period' },
                  { value: 'twice', label: 'Twice' },
                  { value: 'full', label: 'Full period' },
                ]}
                size="xs"
              />
            </Stack>
            <Stack gap={4}>
              <Text size="xs" c="dimmed">
                Color by
              </Text>
              <SegmentedControl
                aria-label="Color by"
                value={colorBy}
                onChange={(v) => setColorBy(v as DiagramColorBy)}
                data={[
                  { value: 'orbit', label: 'Orbit' },
                  { value: 'prop', label: 'Prop' },
                  { value: 'height', label: 'Height' },
                ]}
                size="xs"
              />
            </Stack>
            <Button size="xs" variant="default" leftSection={<CopyIcon size={14} />} onClick={copy}>
              {copied ? 'Copied' : 'Copy as text'}
            </Button>
          </Stack>
        }
      >
        {query.data ? (
          <SiteswapDiagram model={query.data} hands={hands} colorBy={colorBy} />
        ) : query.isError ? (
          <Text size="sm" c="dimmed">
            The diagram could not be drawn: {query.error.message}
          </Text>
        ) : (
          <JugglingLoader message="Drawing the diagram" />
        )}
      </CornerSettingsPopover>
      {query.data && length === 'full' ? (
        <Text size="xs" c="dimmed" ta="center">
          The full period is {query.data.full_period} beats: after that every prop is back in the
          hand it started in.
        </Text>
      ) : null}
    </Stack>
  )
}
