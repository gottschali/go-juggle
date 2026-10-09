import {
  Alert,
  Anchor,
  Badge,
  Button,
  Divider,
  Group,
  Loader,
  SegmentedControl,
  Stack,
  Text,
  Title,
} from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { WarningIcon } from '../icons'
import { useQuery } from '@tanstack/react-query'
import { lazy, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { fetchGraphJSON, fetchPatternGraphJSON, fetchSiteswapInfo } from '../api/siteswap'
import { isLargeStateGraph, stateGraphSize } from '../lib/stateGraphSize'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { cardsFromSiteswap } from '../lib/jugglingCardsSiteswap'
import { parseVanillaThrows } from '../lib/siteswapNotation'
import { AnimatorSlot } from './AnimatorSlot'
import { JugglingCardDiagram } from './JugglingCardDiagram'
import classes from './JugglingCardsSequence.module.css'
import { JugglingLoaderSuspense } from './JugglingLoader'
import { PermutationCircle } from './PermutationCircle'
import { SaveSiteswapToListMenu } from './SaveToListMenu'
import { ShareButton } from './ShareButton'
import { SiteswapLadderDiagram } from './SiteswapLadderDiagram'
import { SiteswapPatternInput } from './SiteswapPatternInput'
import { SiteswapInfoTable } from './SiteswapInfoTable'
import { SiteswapTrivia } from './SiteswapTrivia'
import { dangerColor, invalidColor, validColor, warningColor } from '../colors'

const SiteswapStateGraph = lazy(() =>
  import('./SiteswapStateGraph').then((m) => ({ default: m.SiteswapStateGraph })),
)

const na_ize = (value?: string | number | boolean) => (value === undefined ? 'n/a' : value.toString())

interface SiteswapInfoPanelProps {
  /** When true, only the pattern input and info grid are shown (dashboard card). */
  compact?: boolean
}

export function SiteswapInfoPanel({ compact = false }: SiteswapInfoPanelProps) {
  const [searchParams] = useSearchParams()
  const urlPattern = searchParams.get('pattern')
  const [pattern, setPattern] = useState(() => urlPattern ?? '531')
  // Follow ?pattern= when it changes under a mounted page (e.g. picked from
  // the navigation search while already here).
  const [seenUrlPattern, setSeenUrlPattern] = useState(urlPattern)
  if (urlPattern !== seenUrlPattern) {
    setSeenUrlPattern(urlPattern)
    if (urlPattern) setPattern(urlPattern)
  }
  const [debouncedPattern] = useDebouncedValue(pattern, 350)
  // Condensed (the pattern's own states) by default: the full graph grows
  // combinatorially with props and height.
  const [graphMode, setGraphMode] = useState<'full' | 'condensed'>('condensed')
  // The props/height whose large full graph the user asked to see anyway.
  const [approvedLargeGraph, setApprovedLargeGraph] = useState<string | null>(null)
  const meQuery = useCurrentUser()

  const query = useQuery({
    queryKey: ['siteswap-info', debouncedPattern],
    queryFn: () => fetchSiteswapInfo(debouncedPattern.trim()),
    enabled: debouncedPattern.trim().length > 0,
  })

  const patternTrimmed = debouncedPattern.trim()
  const info = query.data
  // Permutation circle is client-side and vanilla-only. Validity comes from
  // the WASM info result; this only extracts the numeric throws for drawing.
  const vanillaThrows = useMemo(() => parseVanillaThrows(patternTrimmed), [patternTrimmed])
  // The state graph view is vanilla-only (bit-states), so it cannot
  // represent multiplex patterns like [33] (props > height, or multiple props
  // per position). Vanilla patterns always report multiplex === 1.
  const isMultiplex = (info?.multiplex ?? 1) > 1
  const canShowGraph =
    !compact &&
    info?.valid &&
    !isMultiplex &&
    typeof info.props === 'number' &&
    typeof info.max_height === 'number' &&
    // Guard the WASM graph enumeration against combinatorial blow-up.
    info.props <= 20 &&
    info.max_height <= 20

  const graphSize = canShowGraph ? stateGraphSize(info.props!, info.max_height!) : null
  const graphKey = `${info?.props}/${info?.max_height}`
  const largeGraphPending = Boolean(graphSize && isLargeStateGraph(graphSize) && approvedLargeGraph !== graphKey)
  const fullGraphQuery = useQuery({
    queryKey: ['graph-json', info?.props, info?.max_height, 1],
    queryFn: () => fetchGraphJSON(info!.props!, info!.max_height!, 1),
    // Only once the full graph is shown, and for a large one only once asked for.
    enabled: Boolean(canShowGraph) && graphMode === 'full' && !largeGraphPending,
  })
  const patternGraphQuery = useQuery({
    queryKey: ['pattern-graph-json', patternTrimmed],
    queryFn: () => fetchPatternGraphJSON(patternTrimmed),
    enabled: Boolean(canShowGraph) && graphMode === 'condensed',
  })
  const graphQuery = graphMode === 'full' ? fullGraphQuery : patternGraphQuery

  // Build the "open in graph explorer" URL with props and height pre-filled
  const explorerUrl = canShowGraph
    ? `/apps/graph?props=${info!.props}&height=${info!.max_height}`
    : '/apps/graph'

  // Concise textual preview plus a link back to this pattern's info page.
  const shareContent = () => {
    const traits = [
      `${na_ize(info!.props)} props`,
      `period ${na_ize(info!.period)}`,
      `max height ${na_ize(info!.max_height)}`,
      info!.is_prime ? 'prime' : null,
      info!.is_excited ? 'excited' : 'ground state',
    ].filter(Boolean)
    const url = new URL(window.location.href)
    url.search = `?pattern=${encodeURIComponent(info!.notation)}`
    return {
      title: `Siteswap ${info!.notation}`,
      text: `Siteswap ${info!.notation}${info!.name ? ` (${info!.name})` : ''}: ${traits.join(', ')}`,
      url: url.toString(),
    }
  }

  // Card representation (BCKS cards) works for both vanilla and multiplex
  // patterns, unlike the state graph above - it only fails for sync/passing
  // patterns, which cardsFromSiteswap reports as an error.
  const cardsQuery = useQuery({
    queryKey: ['cards-from-siteswap', patternTrimmed],
    queryFn: () => cardsFromSiteswap(patternTrimmed),
    enabled: Boolean(info?.valid),
  })
  const cardsResult = cardsQuery.data ?? null

  return (
    <Stack gap="sm">
      <SiteswapPatternInput value={pattern} onChange={setPattern} />

      {query.isLoading ? (
        <Group gap="xs">
          <Loader size="sm" />
          <Text size="sm">Loading siteswap info...</Text>
        </Group>
      ) : null}

      {query.error instanceof Error ? (
        <Alert color={dangerColor} title="Unable to load siteswap info">
          {query.error.message}
        </Alert>
      ) : null}

      {info ? (
        <Stack gap="xs">
          <Group gap="xs" justify="space-between" wrap="nowrap">
            <Group gap="xs">
              <Text fw={600}>{info.notation}</Text>
              <Badge color={info.valid ? validColor : invalidColor} variant="light">
                {info.valid ? 'Valid' : 'Invalid'}
              </Badge>
              {info.normalized ? <Badge variant="outline">Normalized</Badge> : null}
            </Group>
            {!compact && info.valid ? (
              <Group gap="xs" wrap="nowrap">
                {meQuery.data ? <SaveSiteswapToListMenu notation={info.notation} /> : null}
                <ShareButton content={shareContent} size={22} />
              </Group>
            ) : null}
          </Group>

          {info.name ? (
            <Text size="sm" c="dimmed" fs="italic">
              {info.name}
            </Text>
          ) : null}

          {!info.valid && info.error ? (
            <Alert color={invalidColor} title="Parsing error">
              {info.error}
            </Alert>
          ) : null}

          <SiteswapInfoTable info={info} details={!compact && info.valid} />

          {/* Full-page extras: ladder diagram (vanilla-only, like the
              permutation circle: it cannot draw multiplex or sync throws) */}
          {!compact && info.valid && vanillaThrows ? (
            <>
              <Divider />
              <Stack gap="xs">
                <Title order={5}>Ladder diagram</Title>
                <SiteswapLadderDiagram sequence={patternTrimmed} />
              </Stack>
            </>
          ) : null}

          {/* Full-page: permutation view of the pattern (cycles = orbits) */}
          {!compact && info.valid && vanillaThrows ? (
            <>
              <Divider />
              <Stack gap="xs">
                <Title order={5}>Permutation circle</Title>
                <PermutationCircle throws={vanillaThrows} maxWidth={280} />
              </Stack>
            </>
          ) : null}

          {/* Full-page: pattern state graph (read-only, with pattern highlighted) */}
          {canShowGraph ? (
            <>
              <Divider />
              <Stack gap="xs">
                <Group justify="space-between" align="center">
                  <Title order={5}>State graph</Title>
                  <Group gap="xs">
                    <SegmentedControl
                      size="xs"
                      value={graphMode}
                      onChange={(v) => setGraphMode(v as 'full' | 'condensed')}
                      data={[
                        { label: 'Condensed', value: 'condensed' },
                        { label: 'Full', value: 'full' },
                      ]}
                    />
                    <Anchor component={Link} to={explorerUrl} size="xs" c="dimmed">
                      Open graph
                    </Anchor>
                  </Group>
                </Group>

                {graphMode === 'full' && largeGraphPending && graphSize ? (
                  <Alert color={warningColor} icon={<WarningIcon size={18} />} title="This graph is large">
                    <Stack gap="xs" align="flex-start">
                      <Text size="sm">
                        {info.props} props with throws up to {info.max_height} make{' '}
                        {graphSize.states.toLocaleString('en-US')} states and{' '}
                        {graphSize.transitions.toLocaleString('en-US')} throws between them. Drawing them all can
                        take a while and slow the page down.
                      </Text>
                      <Button size="xs" variant="light" color={warningColor} onClick={() => setApprovedLargeGraph(graphKey)}>
                        Show the full graph anyway
                      </Button>
                    </Stack>
                  </Alert>
                ) : graphQuery.data ? (
                  <JugglingLoaderSuspense message="Loading state graph...">
                    <SiteswapStateGraph data={graphQuery.data} patternView={patternTrimmed} />
                  </JugglingLoaderSuspense>
                ) : graphQuery.isError ? (
                  <Text size="sm" c={dangerColor}>
                    Could not compute the state graph: {(graphQuery.error as Error).message}
                  </Text>
                ) : (
                  <Group gap="xs">
                    <Loader size="sm" />
                    <Text size="sm" c="dimmed">Computing state graph...</Text>
                  </Group>
                )}
              </Stack>
            </>
          ) : null}

          {/* State graph is vanilla-only; explain its absence for multiplex */}
          {!compact && info.valid && isMultiplex ? (
            <>
              <Divider />
              <Stack gap="xs">
                <Title order={5}>State graph</Title>
                <Text size="sm" c="dimmed">
                  State graph is not available for multiplex patterns.
                </Text>
              </Stack>
            </>
          ) : null}

          {/* Full-page: juggling card (BCKS) representation, vanilla or multiplex */}
          {!compact && info.valid && cardsResult ? (
            <>
              <Divider />
              <Stack gap="xs">
                <Group justify="space-between" align="center">
                  <Title order={5}>Juggling cards</Title>
                  {!('error' in cardsResult) && (
                    <Anchor
                      component={Link}
                      to={`/apps/cards?pattern=${encodeURIComponent(patternTrimmed)}`}
                      size="xs"
                      c="dimmed"
                    >
                      Open in Juggling Cards
                    </Anchor>
                  )}
                </Group>
                {'error' in cardsResult ? (
                  <Text size="sm" c="dimmed">
                    Card representation is not available for this pattern ({cardsResult.error})
                  </Text>
                ) : (
                  <Group gap={0} className={classes.strip} wrap="nowrap">
                    {cardsResult.cards.map((card, index) => (
                      <JugglingCardDiagram
                        key={index}
                        card={card}
                        size={72}
                        connectPrev={index > 0}
                        connectNext={index < cardsResult.cards.length - 1}
                      />
                    ))}
                  </Group>
                )}
              </Stack>
            </>
          ) : null}

          {/* Full-page: the animators (third-party embeds and ours) */}
          {!compact && info.valid ? (
            <>
              <Divider />
              <AnimatorSlot pattern={patternTrimmed} propCount={info.props ?? 0} />
            </>
          ) : null}

          {/* Full-page: fun facts about the pattern, last */}
          {!compact && info.valid ? <SiteswapTrivia notation={info.notation} /> : null}
        </Stack>
      ) : null}
    </Stack>
  )
}
