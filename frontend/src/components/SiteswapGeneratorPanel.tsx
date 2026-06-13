import {
  ActionIcon,
  Alert,
  Button,
  Group,
  NumberInput,
  Paper,
  Radio,
  ScrollArea,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import type { FormEvent } from 'react'
import { useMemo, useState } from 'react'
import type { GenerateParams } from '../api/siteswap'
import { fetchGeneratedSiteswaps } from '../api/siteswap'
import type { GeneratedSiteswap } from '../api/types'
import { ExperimentalRibbon } from './ExperimentalRibbon'
import { JugglingLoader } from './JugglingLoader'
import { PropsHeightInputs } from './PropsHeightInputs'
import classes from './SiteswapGeneratorPanel.module.css'

const defaultSorters = 'props=asc,excited=asc,notation=asc'

type FilterMode = 'include' | 'exclude' | 'only'

type ThrowValue = number | string | { height?: number }

const formatThrowValue = (value: ThrowValue) => {
  if (typeof value === 'string') {
    return value
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (value < 10) {
      return value.toString()
    }
    return String.fromCharCode('a'.charCodeAt(0) + value - 10)
  }
  if (typeof value === 'object' && value && typeof value.height === 'number') {
    return formatThrowValue(value.height)
  }
  return ''
}

const formatThrows = (throws?: ThrowValue[]) => {
  if (!throws?.length) {
    return ''
  }
  return throws.map(formatThrowValue).join('')
}

export function SiteswapGeneratorPanel() {
  const [propsValue, setPropsValue] = useState<number | string>(3)
  const [heightLow, setHeightLow] = useState<number | string>(0)
  const [heightHigh, setHeightHigh] = useState<number | string>(8)
  const [periodLow, setPeriodLow] = useState<number | string>(1)
  const [periodHigh, setPeriodHigh] = useState<number | string>(5)
  const [excludeHeights, setExcludeHeights] = useState('0,2')
  const [multiplex, setMultiplex] = useState<number | string>(1)
  const [primeFilter, setPrimeFilter] = useState<FilterMode>('include')
  const [excitedFilter, setExcitedFilter] = useState<FilterMode>('include')

  const parsedProps = Number(propsValue)
  const parsedHeightLow = Number(heightLow)
  const parsedHeightHigh = Number(heightHigh)
  const parsedPeriodLow = Number(periodLow)
  const parsedPeriodHigh = Number(periodHigh)
  const parsedMultiplex = Number(multiplex)
  const hasValidInputs =
    Number.isFinite(parsedProps) &&
    Number.isFinite(parsedHeightLow) &&
    Number.isFinite(parsedHeightHigh) &&
    Number.isFinite(parsedPeriodLow) &&
    Number.isFinite(parsedPeriodHigh) &&
    Number.isFinite(parsedMultiplex) &&
    parsedProps >= 1 &&
    parsedHeightLow >= 0 &&
    parsedHeightHigh >= parsedHeightLow &&
    parsedPeriodLow >= 1 &&
    parsedPeriodHigh >= parsedPeriodLow &&
    parsedMultiplex >= 1

  const currentParams = useMemo(() => {
    if (!hasValidInputs) {
      return null
    }

    return {
      props: parsedProps,
      height: `${parsedHeightLow}-${parsedHeightHigh}`,
      period: `${parsedPeriodLow}-${parsedPeriodHigh}`,
      excludeHeights: excludeHeights.trim(),
      filter: `prime=${primeFilter},excited=${excitedFilter}`,
      sorters: defaultSorters,
      multiplex: parsedMultiplex,
    }
  }, [
    excludeHeights,
    excitedFilter,
    hasValidInputs,
    parsedHeightHigh,
    parsedHeightLow,
    parsedMultiplex,
    parsedPeriodHigh,
    parsedPeriodLow,
    parsedProps,
    primeFilter,
  ])

  // Only query after an explicit submit; starting from the current params
  // would fire the request on mount.
  const [submittedParams, setSubmittedParams] = useState<GenerateParams | null>(null)

  const query = useQuery({
    queryKey: ['siteswap-generator', submittedParams],
    queryFn: () => fetchGeneratedSiteswaps(submittedParams!),
    enabled: Boolean(submittedParams),
  })

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!currentParams) {
      return
    }
    setSubmittedParams(currentParams)
  }

  const renderRow = (siteswap: GeneratedSiteswap) => {
    const entry = formatThrows(siteswap.entry as ThrowValue[])
    const exit = formatThrows(siteswap.exit as ThrowValue[])

    return (
      <Group key={siteswap.notation} gap="xs" align="baseline" wrap="nowrap">
        {entry ? (
          <Text size="sm" c="dimmed">
            {entry}
          </Text>
        ) : null}
        <Text fw={600}>{siteswap.notation}</Text>
        {exit ? (
          <Text size="sm" c="dimmed">
            {exit}
          </Text>
        ) : null}
      </Group>
    )
  }

  return (
    <form onSubmit={handleSubmit}>
      <Stack gap="md">
        <PropsHeightInputs
          propsValue={propsValue}
          heightValue={heightHigh}
          onPropsChange={setPropsValue}
          onHeightChange={setHeightHigh}
        />

        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
          <NumberInput
            label="Min height"
            min={0}
            max={20}
            value={heightLow}
            onChange={setHeightLow}
          />
          <NumberInput
            label="Period min"
            min={1}
            max={20}
            value={periodLow}
            onChange={setPeriodLow}
          />
          <NumberInput
            label="Period max"
            min={1}
            max={20}
            value={periodHigh}
            onChange={setPeriodHigh}
          />
          <TextInput
            label="Exclude heights"
            placeholder="e.g. 0,2"
            value={excludeHeights}
            onChange={(event) => setExcludeHeights(event.currentTarget.value)}
          />
          <ExperimentalRibbon>
            <NumberInput
              label="Multiplex"
              description="Max balls thrown at once"
              min={1}
              max={10}
              value={multiplex}
              onChange={setMultiplex}
            />
          </ExperimentalRibbon>
        </SimpleGrid>

        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
          <Radio.Group label="Prime filter" value={primeFilter} onChange={setPrimeFilter}>
            <Group gap="sm" mt="xs">
              <Radio value="include" label="Include" />
              <Radio value="only" label="Only" />
              <Radio value="exclude" label="Exclude" />
            </Group>
          </Radio.Group>
          <Radio.Group
            label="Excited filter"
            value={excitedFilter}
            onChange={setExcitedFilter}
          >
            <Group gap="sm" mt="xs">
              <Radio value="include" label="Include" />
              <Radio value="only" label="Only" />
              <Radio value="exclude" label="Exclude" />
            </Group>
          </Radio.Group>
        </SimpleGrid>

        <Group justify="space-between" align="flex-end">
          <Text size="xs" c="dimmed">
            Sort order: props → excited → notation
          </Text>
          <Button type="submit" disabled={!currentParams}>
            Generate patterns
          </Button>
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
                <Text size="sm" c="dimmed">
                  Found {query.data.count} siteswaps
                </Text>
                {query.data.count > 0 ? (
                  <Tooltip label="Print results">
                    <ActionIcon
                      className={classes.printButton}
                      variant="subtle"
                      aria-label="Print results"
                      onClick={() => window.print()}
                    >
                      ⎙
                    </ActionIcon>
                  </Tooltip>
                ) : null}
              </Group>
              {query.data.count > 0 ? (
                <ScrollArea.Autosize mah="60vh" type="hover">
                  <Stack gap="xs" className={classes.resultList}>
                    {query.data.siteswaps.map(renderRow)}
                  </Stack>
                </ScrollArea.Autosize>
              ) : (
                <Text size="sm">No siteswaps found matching the criteria.</Text>
              )}
            </Stack>
          </Paper>
        ) : null}
      </Stack>
    </form>
  )
}
