import {
  ActionIcon,
  Alert,
  Button,
  Group,
  Paper,
  Radio,
  RangeSlider,
  ScrollArea,
  SimpleGrid,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core'
import { PrinterIcon } from '@phosphor-icons/react/dist/icons/Printer'
import { CopyIcon } from '@phosphor-icons/react/dist/icons/Copy'
import { CheckIcon } from '@phosphor-icons/react/dist/icons/Check'
import { useQuery } from '@tanstack/react-query'
import type { FormEvent } from 'react'
import { useMemo, useState } from 'react'
import type { GenerateParams } from '../api/siteswap'
import { fetchGeneratedSiteswaps } from '../api/siteswap'
import type { GeneratedSiteswap } from '../api/types'
import { formatThrows, throwToChar } from '../lib/siteswapMatrix'
import type { ThrowValue } from '../lib/siteswapMatrix'
import { HEIGHT_EXCLUDE, HeightFilter } from './HeightFilter'
import type { HeightState } from './HeightFilter'
import { heightStatesToParams } from '../lib/heightStates'
import { SiteswapLink } from './SiteswapLink'
import { MultiplexInput } from './MultiplexInput'
import { JugglingLoader } from './JugglingLoader'
import { PropsBallPicker } from './PropsBallPicker'
import { SortOrderInput } from './SortOrderInput'
import { DEFAULT_SORTERS, serializeSorters } from '../lib/sortOrder'
import type { SortCriterion } from '../lib/sortOrder'
import classes from './SiteswapGeneratorPanel.module.css'

type FilterMode = 'include' | 'exclude' | 'only'

export function SiteswapGeneratorPanel() {
  const [propsValue, setPropsValue] = useState(3)
  const [heightRange, setHeightRange] = useState<[number, number]>([0, 8])
  const [periodRange, setPeriodRange] = useState<[number, number]>([1, 5])
  const [heightStates, setHeightStates] = useState<Record<number, HeightState>>({ 0: HEIGHT_EXCLUDE, 2: HEIGHT_EXCLUDE })
  const [multiplex, setMultiplex] = useState<number | string>(1)
  const [primeFilter, setPrimeFilter] = useState<FilterMode>('include')
  const [excitedFilter, setExcitedFilter] = useState<FilterMode>('include')
  const [orbitFilter, setOrbitFilter] = useState<FilterMode>('include')
  const [separatedFilter, setSeparatedFilter] = useState<FilterMode>('include')
  const [sorters, setSorters] = useState<SortCriterion[]>(DEFAULT_SORTERS)

  const [heightLow, heightHigh] = heightRange
  const [periodLow, periodHigh] = periodRange
  const parsedMultiplex = Number(multiplex)

  const hasValidInputs =
    Number.isFinite(parsedMultiplex) &&
    propsValue >= 1 &&
    heightLow >= 0 &&
    heightHigh >= heightLow &&
    periodLow >= 1 &&
    periodHigh >= periodLow &&
    parsedMultiplex >= 1

  const currentParams = useMemo(() => {
    if (!hasValidInputs) return null

    const { excludeHeights, mustHeights } = heightStatesToParams(heightStates)

    return {
      props: propsValue,
      height: `${heightLow}-${heightHigh}`,
      period: `${periodLow}-${periodHigh}`,
      excludeHeights,
      mustHeights,
      filter: `prime=${primeFilter},excited=${excitedFilter},single_orbit=${orbitFilter},separated=${separatedFilter}`,
      sorters: serializeSorters(sorters),
      multiplex: parsedMultiplex,
    } satisfies GenerateParams
  }, [
    hasValidInputs,
    heightStates,
    excitedFilter,
    heightHigh,
    heightLow,
    parsedMultiplex,
    periodHigh,
    periodLow,
    propsValue,
    primeFilter,
    orbitFilter,
    separatedFilter,
    sorters,
  ])

  const [submittedParams, setSubmittedParams] = useState<GenerateParams | null>(null)
  const [copied, setCopied] = useState(false)

  const query = useQuery({
    queryKey: ['siteswap-generator', submittedParams],
    queryFn: () => fetchGeneratedSiteswaps(submittedParams!),
    enabled: Boolean(submittedParams),
  })

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!currentParams) return
    setSubmittedParams(currentParams)
  }

  const formatRow = (siteswap: GeneratedSiteswap) => {
    const entry = formatThrows(siteswap.entry as ThrowValue[])
    const exit = formatThrows(siteswap.exit as ThrowValue[])
    return [entry, siteswap.notation, exit].filter(Boolean).join(' ')
  }

  const handleCopy = async () => {
    if (!query.data) return
    const text = query.data.siteswaps.map(formatRow).join('\n')
    await navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const renderRow = (siteswap: GeneratedSiteswap) => {
    const entry = formatThrows(siteswap.entry as ThrowValue[])
    const exit = formatThrows(siteswap.exit as ThrowValue[])

    return (
      <Group key={siteswap.notation} gap="xs" align="baseline" wrap="nowrap">
        {entry ? <Text size="sm" c="dimmed">{entry}</Text> : null}
        <SiteswapLink pattern={siteswap.notation} />
        {exit ? <Text size="sm" c="dimmed">{exit}</Text> : null}
      </Group>
    )
  }

  return (
    <form onSubmit={handleSubmit}>
      <Stack gap="md">
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
          <PropsBallPicker value={propsValue} onChange={setPropsValue} />
          <div>
            <Group justify="space-between" mb={4}>
              <Text size="sm" fw={600} style={{ lineHeight: 1.3 }}>Height range</Text>
              <Text size="sm" fw={600} c="blue" style={{ fontVariantNumeric: 'tabular-nums' }}>
                {throwToChar(heightLow)} – {throwToChar(heightHigh)}
              </Text>
            </Group>
            <RangeSlider
              min={0}
              max={20}
              minRange={0}
              value={heightRange}
              onChange={setHeightRange}
              label={null}
            />
          </div>

          <div>
            <Group justify="space-between" mb={4}>
              <Text size="sm" fw={600} style={{ lineHeight: 1.3 }}>Period</Text>
              <Text size="sm" fw={600} c="blue" style={{ fontVariantNumeric: 'tabular-nums' }}>
                {periodLow} – {periodHigh}
              </Text>
            </Group>
            <RangeSlider
              min={1}
              max={20}
              minRange={1}
              value={periodRange}
              onChange={setPeriodRange}
              label={null}
            />
          </div>
          <MultiplexInput value={multiplex} onChange={setMultiplex} />
        </SimpleGrid>

        <HeightFilter
          min={heightLow}
          max={heightHigh}
          states={heightStates}
          onSetState={(h, s) => setHeightStates((prev) => ({ ...prev, [h]: s }))}
          onReset={() => setHeightStates({})}
        />

        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
          <Radio.Group label="Prime filter" value={primeFilter} onChange={(v) => setPrimeFilter(v as FilterMode)}>
            <Group gap="sm" mt="xs">
              <Radio value="include" label="Include" />
              <Radio value="only" label="Only" />
              <Radio value="exclude" label="Exclude" />
            </Group>
          </Radio.Group>
          <Radio.Group label="Excited filter" value={excitedFilter} onChange={(v) => setExcitedFilter(v as FilterMode)}>
            <Group gap="sm" mt="xs">
              <Radio value="include" label="Include" />
              <Radio value="only" label="Only" />
              <Radio value="exclude" label="Exclude" />
            </Group>
          </Radio.Group>
          <Radio.Group label="Single orbit" value={orbitFilter} onChange={(v) => setOrbitFilter(v as FilterMode)}>
            <Group gap="sm" mt="xs">
              <Radio value="include" label="Include" />
              <Radio value="only" label="Only" />
              <Radio value="exclude" label="Exclude" />
            </Group>
          </Radio.Group>
          <Radio.Group label="Separate orbits" value={separatedFilter} onChange={(v) => setSeparatedFilter(v as FilterMode)}>
            <Group gap="sm" mt="xs">
              <Radio value="include" label="Include" />
              <Radio value="only" label="Only" />
              <Radio value="exclude" label="Exclude" />
            </Group>
          </Radio.Group>
        </SimpleGrid>

        <SortOrderInput value={sorters} onChange={setSorters} />

        <Group justify="flex-end">
          <Button type="submit" disabled={!currentParams}>Generate patterns</Button>
        </Group>

        {query.isFetching ? <JugglingLoader message="Generating patterns…" /> : null}

        {query.error instanceof Error ? (
          <Alert color="red" title="Unable to generate patterns">
            {query.error.message}
          </Alert>
        ) : null}

        {query.data ? (
          <Paper withBorder radius="md" p="sm" className={classes.results}>
            <Stack gap="xs">
              <Group justify="space-between" align="center" wrap="nowrap">
                <Text size="sm" c="dimmed">Found {query.data.count} siteswaps</Text>
                {query.data.count > 0 ? (
                  <Group gap="xs" wrap="nowrap">
                    <Tooltip label={copied ? 'Copied!' : 'Copy results'}>
                      <ActionIcon
                        className={classes.printButton}
                        variant="subtle"
                        aria-label="Copy results"
                        onClick={handleCopy}
                      >
                        {copied ? <CheckIcon size={32} /> : <CopyIcon size={32} />}
                      </ActionIcon>
                    </Tooltip>
                    <Tooltip label="Print results">
                      <ActionIcon
                        className={classes.printButton}
                        variant="subtle"
                        aria-label="Print results"
                        onClick={() => window.print()}
                      >
                        <PrinterIcon size={32} />
                      </ActionIcon>
                    </Tooltip>
                  </Group>
                ) : null}
              </Group>
              {query.data.count > 0 ? (
                <ScrollArea.Autosize mah="60vh" type="hover">
                  <Stack gap="xs" className={classes.resultList}>
                    {query.data.siteswaps.map(renderRow)}
                  </Stack>
                </ScrollArea.Autosize>
              ) : (
                <Text size="sm">
                  {query.data.reason || 'No siteswaps found matching the criteria.'}
                </Text>
              )}
            </Stack>
          </Paper>
        ) : null}
      </Stack>
    </form>
  )
}
