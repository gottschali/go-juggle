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
  TextInput,
  Tooltip,
} from '@mantine/core'
import { PrinterIcon } from '@phosphor-icons/react/dist/icons/Printer'
import { CopyIcon } from '@phosphor-icons/react/dist/icons/Copy'
import { CheckIcon } from '@phosphor-icons/react/dist/icons/Check'
import { TableIcon } from '@phosphor-icons/react/dist/icons/Table'
import { ListIcon } from '@phosphor-icons/react/dist/icons/List'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/icons/MagnifyingGlass'
import { CodeIcon } from '@phosphor-icons/react/dist/icons/Code'
import { BookmarkSimpleIcon } from '@phosphor-icons/react/dist/icons/BookmarkSimple'
import { useQuery } from '@tanstack/react-query'
import type { FormEvent } from 'react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { GenerateParams } from '../api/siteswap'
import { fetchGeneratedSiteswaps } from '../api/siteswap'
import type { GeneratedSiteswap } from '../api/types'
import { throwToChar } from '../lib/siteswapNotation'
import { HEIGHT_EXCLUDE, HeightFilter } from './HeightFilter'
import type { HeightState } from './HeightFilter'
import { heightStatesToParams, paramsToHeightStates } from '../lib/heightStates'
import { SiteswapLink } from './SiteswapLink'
import { MultiplexInput } from './MultiplexInput'
import { JugglingLoader } from './JugglingLoader'
import { PropsBallPicker } from './PropsBallPicker'
import { ShareButton } from './ShareButton'
import { SortOrderInput } from './SortOrderInput'
import { GeneratorResultsTable } from './GeneratorResultsTable'
import { DEFAULT_SORTERS, parseSorters, serializeSorters } from '../lib/sortOrder'
import type { SortCriterion } from '../lib/sortOrder'
import { SaveSiteswapsToListModal } from './SaveSiteswapsToListModal'
import { useCurrentUser } from '../hooks/useCurrentUser'
import classes from './SiteswapGeneratorPanel.module.css'

type FilterMode = 'include' | 'exclude' | 'only'
type ViewMode = 'list' | 'table'

/** Reads the `prime=only,excited=include,...` filter spec back into per-field modes. */
function parseFilterModes(filterStr: string | null): {
  prime: FilterMode
  excited: FilterMode
  orbit: FilterMode
} {
  const modes: Partial<Record<string, FilterMode>> = {}
  for (const pair of (filterStr ?? '').split(',')) {
    const [key, val] = pair.split('=')
    if (key && (val === 'include' || val === 'exclude' || val === 'only')) modes[key] = val
  }
  return {
    prime: modes.prime ?? 'only',
    excited: modes.excited ?? 'include',
    orbit: modes.single_orbit ?? 'include',
  }
}

/** Parses "3-5" style range strings from the URL; falls back on any mismatch. */
function parseRangeParam(value: string | null, fallback: [number, number]): [number, number] {
  if (!value) return fallback
  const [lo, hi] = value.split('-').map(Number)
  return Number.isFinite(lo) && Number.isFinite(hi) ? [lo, hi] : fallback
}

function FilterModeRadio({
  label,
  value,
  onChange,
}: {
  label: string
  value: FilterMode
  onChange: (mode: FilterMode) => void
}) {
  return (
    <Radio.Group label={label} value={value} onChange={(v) => onChange(v as FilterMode)}>
      <Group gap="sm" mt="xs">
        <Radio value="include" label="Include" />
        <Radio value="only" label="Only" />
        <Radio value="exclude" label="Exclude" />
      </Group>
    </Radio.Group>
  )
}

export function SiteswapGeneratorPanel() {
  const [searchParams, setSearchParams] = useSearchParams()
  const initialFilterModes = useMemo(() => parseFilterModes(searchParams.get('filter')), []) // eslint-disable-line react-hooks/exhaustive-deps

  const [propsValue, setPropsValue] = useState(() => {
    const p = Number(searchParams.get('props'))
    return Number.isFinite(p) && p >= 1 ? p : 3
  })
  const [heightRange, setHeightRange] = useState<[number, number]>(() =>
    parseRangeParam(searchParams.get('height'), [0, 8]),
  )
  const [periodRange, setPeriodRange] = useState<[number, number]>(() =>
    parseRangeParam(searchParams.get('period'), [1, 5]),
  )
  const [heightStates, setHeightStates] = useState<Record<number, HeightState>>(() => {
    const exclude = searchParams.get('exclude')
    const must = searchParams.get('must')
    if (exclude === null && must === null) return { 0: HEIGHT_EXCLUDE, 2: HEIGHT_EXCLUDE }
    return paramsToHeightStates(exclude ?? '', must ?? '')
  })
  const [multiplex, setMultiplex] = useState<number | string>(() => searchParams.get('multiplex') ?? 1)
  const [primeFilter, setPrimeFilter] = useState<FilterMode>(initialFilterModes.prime)
  const [excitedFilter, setExcitedFilter] = useState<FilterMode>(initialFilterModes.excited)
  const [orbitFilter, setOrbitFilter] = useState<FilterMode>(initialFilterModes.orbit)
  const [sorters, setSorters] = useState<SortCriterion[]>(() => {
    const parsed = parseSorters(searchParams.get('sorters') ?? '')
    return parsed.length > 0 ? parsed : DEFAULT_SORTERS
  })
  const [search, setSearch] = useState('')
  const [regexMode, setRegexMode] = useState(false)
  const [viewMode, setViewMode] = useState<ViewMode>('list')

  const [heightLow, rawHeightHigh] = heightRange
  // A max height below the prop count can never be juggled (generator.go
  // rejects it): derive the effective top instead of storing it, so props
  // changes can't leave heightRange briefly infeasible.
  const heightHigh = Math.max(rawHeightHigh, propsValue)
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
      filter: `prime=${primeFilter},excited=${excitedFilter},single_orbit=${orbitFilter}`,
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
    sorters,
  ])

  // Keep the address bar in sync with the live settings so Share (and a
  // plain reload) carries the full generator configuration.
  useEffect(() => {
    if (!currentParams) return
    const next = new URLSearchParams()
    next.set('props', String(currentParams.props))
    next.set('height', currentParams.height)
    next.set('period', currentParams.period)
    if (currentParams.excludeHeights) next.set('exclude', currentParams.excludeHeights)
    if (currentParams.mustHeights) next.set('must', currentParams.mustHeights)
    if (currentParams.filter) next.set('filter', currentParams.filter)
    if (currentParams.sorters) next.set('sorters', currentParams.sorters)
    next.set('multiplex', String(currentParams.multiplex))
    setSearchParams(next, { replace: true })
  }, [currentParams, setSearchParams])

  const [submittedParams, setSubmittedParams] = useState<GenerateParams | null>(null)
  const [copied, setCopied] = useState(false)
  const [savingToList, setSavingToList] = useState(false)
  const meQuery = useCurrentUser()

  const query = useQuery({
    queryKey: ['siteswap-generator', submittedParams],
    queryFn: () => fetchGeneratedSiteswaps(submittedParams!),
    enabled: Boolean(submittedParams),
  })

  // An invalid regex while typing; surfaced on the input instead of being
  // swallowed, so a broken pattern doesn't silently look like "no filter".
  const regexError = useMemo(() => {
    if (!regexMode || !search) return null
    try {
      new RegExp(search)
      return null
    } catch (err) {
      return err instanceof Error ? err.message : 'Invalid regular expression'
    }
  }, [regexMode, search])

  // Client-side text filter over the already-generated results: never
  // triggers a regeneration, just narrows what's displayed.
  const filteredSiteswaps = useMemo(() => {
    const all = query.data?.siteswaps ?? []
    if (!search) return all
    if (regexMode) {
      if (regexError) return []
      const re = new RegExp(search)
      return all.filter((s) => re.test(s.notation))
    }
    return all.filter((s) => s.notation.includes(search))
  }, [query.data, search, regexMode, regexError])

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!currentParams) return
    setSubmittedParams(currentParams)
  }

  const rowParts = (siteswap: GeneratedSiteswap) => ({
    entry: siteswap.entry ?? '',
    exit: siteswap.exit ?? '',
  })

  const formatRow = (siteswap: GeneratedSiteswap) => {
    const { entry, exit } = rowParts(siteswap)
    return [entry, siteswap.notation, exit].filter(Boolean).join(' ')
  }

  const handleCopy = async () => {
    if (!query.data) return
    const text = filteredSiteswaps.map(formatRow).join('\n')
    await navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  // Share the generated (and currently filtered) list with the parameters
  // that produced it.
  const shareResults = () => {
    const params = submittedParams!
    const header =
      `${filteredSiteswaps.length} siteswaps for ${params.props} props ` +
      `(height ${params.height}, period ${params.period})`
    return {
      title: 'Generated siteswaps',
      text: `${header}:\n${filteredSiteswaps.map(formatRow).join('\n')}`,
      url: window.location.href,
    }
  }

  const renderRow = (siteswap: GeneratedSiteswap) => {
    const { entry, exit } = rowParts(siteswap)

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
              value={[heightLow, heightHigh]}
              onChange={([lo, hi]) => setHeightRange([lo, Math.max(hi, propsValue)])}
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
              max={11}
              minRange={1}
              value={periodRange}
              onChange={setPeriodRange}
              label={null}
            />
            <Text size="xs" c="dimmed" mt={2}>
              Capped at 11 while generation runs on a single core - raise once it's faster.
            </Text>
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
          <FilterModeRadio label="Prime filter" value={primeFilter} onChange={setPrimeFilter} />
          <FilterModeRadio label="Excited filter" value={excitedFilter} onChange={setExcitedFilter} />
          <FilterModeRadio label="Single orbit" value={orbitFilter} onChange={setOrbitFilter} />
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
                <Text size="sm" c="dimmed">
                  {search
                    ? `Found ${filteredSiteswaps.length} of ${query.data.count} siteswaps`
                    : `Found ${query.data.count} siteswaps`}
                </Text>
                {query.data.count > 0 ? (
                  <Group gap="xs" wrap="nowrap">
                    <Tooltip label={viewMode === 'list' ? 'Table view' : 'List view'}>
                      <ActionIcon
                        className={classes.printButton}
                        variant="subtle"
                        aria-label={viewMode === 'list' ? 'Switch to table view' : 'Switch to list view'}
                        onClick={() => setViewMode(viewMode === 'list' ? 'table' : 'list')}
                      >
                        {viewMode === 'list' ? <TableIcon size={32} /> : <ListIcon size={32} />}
                      </ActionIcon>
                    </Tooltip>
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
                    <ShareButton content={shareResults} className={classes.printButton} />
                    {meQuery.data ? (
                      <Tooltip label="Save to a list">
                        <ActionIcon
                          className={classes.printButton}
                          variant="subtle"
                          aria-label="Save results to a list"
                          onClick={() => setSavingToList(true)}
                          disabled={filteredSiteswaps.length === 0}
                        >
                          <BookmarkSimpleIcon size={32} />
                        </ActionIcon>
                      </Tooltip>
                    ) : null}
                  </Group>
                ) : null}
              </Group>

              {query.data.count > 0 ? (
                <Group gap="xs" wrap="nowrap">
                  <TextInput
                    placeholder="Filter by notation"
                    aria-label="Filter by notation"
                    leftSection={<MagnifyingGlassIcon size={16} />}
                    value={search}
                    onChange={(event) => setSearch(event.currentTarget.value)}
                    error={regexError}
                    style={{ flex: 1 }}
                  />
                  <Tooltip label={regexMode ? 'Regex mode (on)' : 'Regex mode (off)'}>
                    <ActionIcon
                      variant={regexMode ? 'filled' : 'default'}
                      aria-label="Toggle regex mode"
                      onClick={() => setRegexMode((v) => !v)}
                    >
                      <CodeIcon size={18} />
                    </ActionIcon>
                  </Tooltip>
                </Group>
              ) : null}

              {query.data.count === 0 ? (
                <Text size="sm">
                  {query.data.reason || 'No siteswaps found matching the criteria.'}
                </Text>
              ) : filteredSiteswaps.length === 0 ? (
                <Text size="sm" c="dimmed">
                  {regexError ? 'Fix the regular expression above to see matches.' : `No siteswaps match “${search}”.`}
                </Text>
              ) : viewMode === 'table' ? (
                <GeneratorResultsTable siteswaps={filteredSiteswaps} />
              ) : (
                <ScrollArea.Autosize mah="60vh" type="hover">
                  <Stack gap="xs" className={classes.resultList}>
                    {filteredSiteswaps.map(renderRow)}
                  </Stack>
                </ScrollArea.Autosize>
              )}
            </Stack>
            {savingToList && submittedParams ? (
              <SaveSiteswapsToListModal
                opened
                onClose={() => setSavingToList(false)}
                notations={filteredSiteswaps.map((s) => s.notation)}
                defaultName={`${submittedParams.props} props, height ${submittedParams.height}, period ${submittedParams.period}`}
                defaultDescription="Saved from the Siteswap Generator."
              />
            ) : null}
          </Paper>
        ) : null}
      </Stack>
    </form>
  )
}
