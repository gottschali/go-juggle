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
import { lazy, Suspense, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { fetchSiteswapInfo } from '../api/siteswap'
import type { SiteswapInfo } from '../api/types'
import { JugglingLoader } from './JugglingLoader'
import { SiteswapLadderDiagram } from './SiteswapLadderDiagram'
import { SiteswapPatternInput } from './SiteswapPatternInput'

const SiteswapStateGraph = lazy(() =>
  import('./SiteswapStateGraph').then((m) => ({ default: m.SiteswapStateGraph })),
)

const formatBoolean = (value?: boolean) => (value ? 'Yes' : 'No')

const getInfoItems = (info: SiteswapInfo) => [
  { label: 'Valid', value: formatBoolean(info.valid) },
  { label: 'Props', value: info.props ?? '—' },
  { label: 'Jugglers', value: info.jugglers ?? '—' },
  { label: 'Period', value: info.period ?? '—' },
  { label: 'Max height', value: info.max_height ?? '—' },
  { label: 'Prime', value: formatBoolean(info.is_prime) },
  { label: 'Excited', value: formatBoolean(info.is_excited) },
  { label: 'Multiplex', value: info.multiplex ?? '—' },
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
  const canShowGraph =
    !compact && info?.valid && typeof info.props === 'number' && typeof info.max_height === 'number'

  // Build the "open in graph explorer" URL with props and height pre-filled
  const explorerUrl = canShowGraph
    ? `/apps/graph?props=${info!.props}&height=${info!.max_height}`
    : '/apps/graph'

  return (
    <Stack gap="sm">
      <SiteswapPatternInput value={pattern} onChange={setPattern} />

      {query.isLoading ? (
        <Group gap="xs">
          <Loader size="sm" />
          <Text size="sm">Loading siteswap info…</Text>
        </Group>
      ) : null}

      {query.error instanceof Error ? (
        <Alert color="red" title="Unable to load siteswap info">
          {query.error.message}
        </Alert>
      ) : null}

      {info ? (
        <Stack gap="xs">
          <Group gap="xs">
            <Text fw={600}>{info.notation}</Text>
            <Badge color={info.valid ? 'green' : 'red'} variant="light">
              {info.valid ? 'Valid' : 'Invalid'}
            </Badge>
            {info.normalized ? <Badge variant="outline">Normalized</Badge> : null}
          </Group>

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

          {/* Full-page extras: ladder diagram */}
          {!compact && info.valid ? (
            <>
              <Divider />
              <SiteswapLadderDiagram sequence={patternTrimmed} />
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
                      Open graph explorer →
                    </Anchor>
                  </Group>
                </Group>

                <Suspense fallback={<JugglingLoader message="Loading state graph…" />}>
                  <SiteswapStateGraph
                    balls={info.props!}
                    height={info.max_height!}
                    patternView={patternTrimmed}
                    condensed={graphMode === 'condensed'}
                  />
                </Suspense>
              </Stack>
            </>
          ) : null}
        </Stack>
      ) : null}
    </Stack>
  )
}
