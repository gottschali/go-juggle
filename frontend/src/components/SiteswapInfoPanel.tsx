import {
  Alert,
  Anchor,
  Badge,
  Divider,
  Group,
  Loader,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Text,
  Title,
} from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { useQuery } from '@tanstack/react-query'
import { lazy, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { fetchGraphJSON, fetchSiteswapInfo } from '../api/siteswap'
import type { SiteswapInfo } from '../api/types'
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
import { SiteswapLink } from './SiteswapLink'
import { SiteswapPatternInput } from './SiteswapPatternInput'
import { SiteswapStatesSequence } from './SiteswapStatesSequence'

const SiteswapStateGraph = lazy(() =>
  import('./SiteswapStateGraph').then((m) => ({ default: m.SiteswapStateGraph })),
)

const formatBoolean = (value?: boolean) => (value ? 'Yes' : 'No')

const na_ize = (value?: string | number | boolean) => (value === undefined ? 'n/a' : value.toString())

const getInfoItems = (info: SiteswapInfo) => [
  { label: 'Valid', value: formatBoolean(info.valid) },
  { label: 'Props', value: na_ize(info.props) },
  { label: 'Jugglers', value: na_ize(info.jugglers) },
  { label: 'Period', value: na_ize(info.period) },
  { label: 'Max height', value: na_ize(info.max_height) },
  { label: 'Prime', value: formatBoolean(info.is_prime) },
  { label: 'Excited', value: formatBoolean(info.is_excited) },
  { label: 'Multiplex', value: na_ize(info.multiplex) },
]

interface SiteswapInfoPanelProps {
  /** When true, only the pattern input and info grid are shown (dashboard card). */
  compact?: boolean
}

export function SiteswapInfoPanel({ compact = false }: SiteswapInfoPanelProps) {
  const [searchParams] = useSearchParams()
  const [pattern, setPattern] = useState(() => searchParams.get('pattern') ?? '531')
  const [debouncedPattern] = useDebouncedValue(pattern, 350)
  const [graphMode, setGraphMode] = useState<'full' | 'condensed'>('full')
  const meQuery = useCurrentUser()

  const query = useQuery({
    queryKey: ['siteswap-info', debouncedPattern],
    queryFn: () => fetchSiteswapInfo(debouncedPattern.trim()),
    enabled: debouncedPattern.trim().length > 0,
  })

  const infoItems = useMemo(
    () => (query.data ? getInfoItems(query.data) : []),
    [query.data],
  )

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

  const graphQuery = useQuery({
    queryKey: ['graph-json', info?.props, info?.max_height, 1],
    queryFn: () => fetchGraphJSON(info!.props!, info!.max_height!, 1),
    enabled: Boolean(canShowGraph),
  })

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
        <Alert color="red" title="Unable to load siteswap info">
          {query.error.message}
        </Alert>
      ) : null}

      {info ? (
        <Stack gap="xs">
          <Group gap="xs" justify="space-between" wrap="nowrap">
            <Group gap="xs">
              <Text fw={600}>{info.notation}</Text>
              <Badge color={info.valid ? 'green' : 'red'} variant="light">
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
            <Alert color="orange" title="Parsing error">
              {info.error}
            </Alert>
          ) : null}

          <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="xs">
            {infoItems.map((item) => (
              <Group key={item.label} justify="space-between">
                <Text size="sm" c="dimmed">{item.label}</Text>
                <Text size="sm" fw={500}>{item.value}</Text>
              </Group>
            ))}
          </SimpleGrid>

          {/* States, decomposition, orbits (full view only) */}
          {!compact && info.valid ? (
            <>
              {info.is_excited && info.entry ? (
                <Group justify="space-between" align="flex-start">
                  <Text size="sm" c="dimmed">Entry</Text>
                  <Text size="sm">{info.entry}</Text>
                </Group>
              ) : null}
              {/* TODO: add a link to a transition app that allows to
                  calculate arbitrary transition from/to of this pattern */}
              {info.is_excited && info.exit ? (
                <Group justify="space-between" align="flex-start">
                  <Text size="sm" c="dimmed">Exit</Text>
                  <Text size="sm">{info.exit}</Text>
                </Group>
              ) : null}
              {info.states && info.states.length > 0 ? (
                <Group justify="space-between" align="flex-start">
                  <Text size="sm" c="dimmed">States</Text>
                  <SiteswapStatesSequence states={info.states} />
                </Group>
              ) : null}

              {info.composition && info.composition.length > 0 ? (
                <Group justify="space-between" align="flex-start">
                  <Text size="sm" c="dimmed">Decomposition</Text>
                  <Group gap="xs" wrap="wrap" justify="flex-end">
                    {info.composition.map((p, i) => (
                      <SiteswapLink key={i} pattern={p} />
                    ))}
                  </Group>
                </Group>
              ) : null}

              {info.orbits && info.orbits.length > 0 ? (
                <Group justify="space-between" align="flex-start">
                  <Text size="sm" c="dimmed">Orbits</Text>
                  <Group gap="xs" wrap="wrap" justify="flex-end">
                    {info.orbits.map((p, i) => (
                      <SiteswapLink key={i} pattern={p} />
                    ))}
                  </Group>
                </Group>
              ) : null}

              {info.inverse ? (
                <Group justify="space-between" align="flex-start">
                  <Text size="sm" c="dimmed">Inverse</Text>
                  <SiteswapLink pattern={info.inverse} />
                </Group>
              ) : null}
            </>
          ) : null}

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
                        { label: 'Full', value: 'full' },
                        { label: 'Condensed', value: 'condensed' },
                      ]}
                    />
                    <Anchor component={Link} to={explorerUrl} size="xs" c="dimmed">
                      Open graph
                    </Anchor>
                  </Group>
                </Group>

                {graphQuery.data ? (
                  <JugglingLoaderSuspense message="Loading state graph...">
                    <SiteswapStateGraph
                      data={graphQuery.data}
                      patternView={patternTrimmed}
                      condensed={graphMode === 'condensed'}
                    />
                  </JugglingLoaderSuspense>
                ) : graphQuery.isError ? (
                  <Text size="sm" c="red">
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

          {/* Full-page: third-party embeds until @gojuggle/animator ships (M0) */}
          {!compact && info.valid ? (
            <>
              <Divider />
              <AnimatorSlot pattern={patternTrimmed} propCount={info.props ?? 0} />
            </>
          ) : null}
        </Stack>
      ) : null}
    </Stack>
  )
}
