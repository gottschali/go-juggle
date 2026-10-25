import {
  ActionIcon,
  Alert,
  Button,
  Group,
  Paper,
  Radio,
  RangeSlider,
  ScrollArea,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core'
import {
  CodeIcon,
  CopyIcon,
  DoneIcon,
  ListViewIcon,
  PrintIcon,
  SaveToListIcon,
  SearchIcon,
  TableViewIcon,
} from '../icons'
import type { FormEvent, ReactNode } from 'react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { GenerateParams } from '../api/siteswap'
import type { GeneratedSiteswap } from '../api/types'
import { useGeneratorStream } from '../hooks/useGeneratorStream'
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
import { GeneratorResultsPager } from './GeneratorResultsPager'
import { DEFAULT_PAGE_SIZE, pageCountOf, pageSizeOf, pageSliceOf } from '../lib/paging'
import { DEFAULT_SORTERS, parseSorters, serializeSorters } from '../lib/sortOrder'
import type { SortCriterion } from '../lib/sortOrder'
import { SaveSiteswapsToListModal } from './SaveSiteswapsToListModal'
import { useCurrentUser } from '../hooks/useCurrentUser'
import classes from './SiteswapGeneratorPanel.module.css'
import { accentColor, dangerColor, infoColor, warningColor } from '../colors'
import { Term } from './Term'

type FilterMode = 'include' | 'exclude' | 'only'
type ViewMode = 'list' | 'table'

/**
 * How many patterns a run collects before it gives up. The search space grows
 * fast enough that a few clicks on the period slider can ask for millions of
 * patterns; the default caps that at a number a browser can still show, and
 * the result says so when it bites.
 */
const LIMIT_OPTIONS = ['1000', '10000', '100000', '0']
const DEFAULT_LIMIT = '10000'

const formatLimit = (limit: string) =>
  limit === '0' ? 'No limit' : Number(limit).toLocaleString('en-US').replace(/,/g, ' ')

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
  label: ReactNode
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

export default function SiteswapGeneratorPanel() {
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
  const [multiplex, setMultiplex] = useState<number | string>(
    () => searchParams.get('multiplex') ?? 1,
  )
  const [limit, setLimit] = useState<string>(() => {
    const value = searchParams.get('limit')
    return value !== null && LIMIT_OPTIONS.includes(value) ? value : DEFAULT_LIMIT
  })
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
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState<string>(DEFAULT_PAGE_SIZE)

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
      limit: Number(limit),
    } satisfies GenerateParams
  }, [
    hasValidInputs,
    heightStates,
    excitedFilter,
    heightHigh,
    heightLow,
    limit,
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
    next.set('limit', limit)
    setSearchParams(next, { replace: true })
  }, [currentParams, limit, setSearchParams])

  const [submittedParams, setSubmittedParams] = useState<GenerateParams | null>(null)
  const [copied, setCopied] = useState(false)
  const [savingToList, setSavingToList] = useState(false)
  const meQuery = useCurrentUser()

  const generation = useGeneratorStream()
  const { siteswaps, status, truncated, reason, error, start, stop } = generation
  const running = status === 'running'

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
    if (!search) return siteswaps
    if (regexMode) {
      if (regexError) return []
      const re = new RegExp(search)
      return siteswaps.filter((s) => re.test(s.notation))
    }
    return siteswaps.filter((s) => s.notation.includes(search))
  }, [siteswaps, search, regexMode, regexError])

  // Narrowing the list (a text filter, a smaller page size) can leave `page`
  // past the end of it, so the page actually shown is derived, not stored.
  const pageCount = pageCountOf(filteredSiteswaps.length, pageSizeOf(pageSize))
  const currentPage = Math.min(page, pageCount)

  const visibleSiteswaps = useMemo(
    () => pageSliceOf(filteredSiteswaps, currentPage, pageSizeOf(pageSize)),
    [filteredSiteswaps, currentPage, pageSize],
  )

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!currentParams) return
    setSubmittedParams(currentParams)
    setPage(1)
    start(currentParams)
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
        {entry ? (
          <Text size="sm" c="dimmed">
            {entry}
          </Text>
        ) : null}
        <SiteswapLink pattern={siteswap.notation} />
        {exit ? (
          <Text size="sm" c="dimmed">
            {exit}
          </Text>
        ) : null}
      </Group>
    )
  }

  // The count line doubles as the live progress readout while a search runs.
  const countLabel = search
    ? `Found ${filteredSiteswaps.length} of ${siteswaps.length} siteswaps`
    : `Found ${siteswaps.length} siteswaps`

  return (
    <form onSubmit={handleSubmit}>
      <Stack gap="md">
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
          <PropsBallPicker value={propsValue} onChange={setPropsValue} />
          <div>
            <Group justify="space-between" mb={4}>
              <Text size="sm" fw={600} lh={1.3}>
                Height range
              </Text>
              <Text
                size="sm"
                fw={600}
                c={accentColor}
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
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
              thumbFromLabel="Lowest throw height"
              thumbToLabel="Highest throw height"
            />
          </div>

          <div>
            <Group justify="space-between" mb={4}>
              <Text size="sm" fw={600} lh={1.3}>
                Period
              </Text>
              <Text
                size="sm"
                fw={600}
                c={accentColor}
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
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
              thumbFromLabel="Shortest period"
              thumbToLabel="Longest period"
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
          <FilterModeRadio
            label={
              <>
                <Term id="prime" link={false}>
                  Prime
                </Term>{' '}
                filter
              </>
            }
            value={primeFilter}
            onChange={setPrimeFilter}
          />
          <FilterModeRadio
            label={
              <>
                <Term id="excited" link={false}>
                  Excited
                </Term>{' '}
                filter
              </>
            }
            value={excitedFilter}
            onChange={setExcitedFilter}
          />
          <FilterModeRadio
            label={
              <Term id="monorb" link={false}>
                Single orbit
              </Term>
            }
            value={orbitFilter}
            onChange={setOrbitFilter}
          />
          <Select
            label="Result limit"
            description="Stop the search once it has found this many patterns"
            data={LIMIT_OPTIONS.map((value) => ({ value, label: formatLimit(value) }))}
            value={limit}
            onChange={(value) => setLimit(value ?? DEFAULT_LIMIT)}
            allowDeselect={false}
          />
        </SimpleGrid>

        <SortOrderInput value={sorters} onChange={setSorters} />

        <Group justify="flex-end">
          {running ? (
            <Button variant="default" onClick={stop}>
              Stop
            </Button>
          ) : null}
          <Button type="submit" disabled={!currentParams || running}>
            Generate patterns
          </Button>
        </Group>

        {running ? (
          <JugglingLoader
            message={`Generating patterns… ${siteswaps.length.toLocaleString('en-US')} found`}
          />
        ) : null}

        {error ? (
          <Alert color={dangerColor} title="Unable to generate patterns">
            {error.message}
          </Alert>
        ) : null}

        {status !== 'idle' && (status !== 'error' || siteswaps.length > 0) ? (
          <Paper radius="md" p="sm" className={classes.results}>
            <Stack gap="xs">
              <Group justify="space-between" align="center" wrap="nowrap">
                <Text size="sm" c="dimmed">
                  {running ? `${countLabel} so far…` : countLabel}
                </Text>
                {siteswaps.length > 0 ? (
                  <Group gap="xs" wrap="nowrap">
                    <Tooltip label={viewMode === 'list' ? 'Table view' : 'List view'}>
                      <ActionIcon
                        className={classes.printButton}
                        aria-label={
                          viewMode === 'list' ? 'Switch to table view' : 'Switch to list view'
                        }
                        onClick={() => setViewMode(viewMode === 'list' ? 'table' : 'list')}
                      >
                        {viewMode === 'list' ? (
                          <TableViewIcon size={32} />
                        ) : (
                          <ListViewIcon size={32} />
                        )}
                      </ActionIcon>
                    </Tooltip>
                    <Tooltip label={copied ? 'Copied!' : 'Copy results'}>
                      <ActionIcon
                        className={classes.printButton}
                        aria-label="Copy results"
                        onClick={handleCopy}
                      >
                        {copied ? <DoneIcon size={32} /> : <CopyIcon size={32} />}
                      </ActionIcon>
                    </Tooltip>
                    <Tooltip label="Print results">
                      <ActionIcon
                        className={classes.printButton}
                        aria-label="Print results"
                        onClick={() => window.print()}
                      >
                        <PrintIcon size={32} />
                      </ActionIcon>
                    </Tooltip>
                    <ShareButton content={shareResults} className={classes.printButton} />
                    {meQuery.data ? (
                      <Tooltip label="Save to a list">
                        <ActionIcon
                          className={classes.printButton}
                          aria-label="Save results to a list"
                          onClick={() => setSavingToList(true)}
                          disabled={filteredSiteswaps.length === 0}
                        >
                          <SaveToListIcon size={32} />
                        </ActionIcon>
                      </Tooltip>
                    ) : null}
                  </Group>
                ) : null}
              </Group>

              {truncated ? (
                <Alert color={warningColor} py="xs">
                  Stopped at the limit of {formatLimit(limit)} patterns - raise the result limit to
                  search further.
                </Alert>
              ) : null}

              {status === 'stopped' && !truncated ? (
                <Alert color={infoColor} py="xs">
                  Search stopped early; these are the patterns found so far.
                </Alert>
              ) : null}

              {siteswaps.length > 0 ? (
                <Group gap="xs" wrap="nowrap">
                  <TextInput
                    placeholder="Filter by notation"
                    aria-label="Filter by notation"
                    leftSection={<SearchIcon size={16} />}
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

              {siteswaps.length === 0 ? (
                <Text size="sm">
                  {running ? 'Searching…' : reason || 'No siteswaps found matching the criteria.'}
                </Text>
              ) : filteredSiteswaps.length === 0 ? (
                <Text size="sm" c="dimmed">
                  {regexError
                    ? 'Fix the regular expression above to see matches.'
                    : `No siteswaps match “${search}”.`}
                </Text>
              ) : (
                <>
                  <GeneratorResultsPager
                    total={filteredSiteswaps.length}
                    page={currentPage}
                    onPageChange={setPage}
                    pageSize={pageSize}
                    onPageSizeChange={(value) => {
                      setPageSize(value)
                      setPage(1)
                    }}
                  />
                  {viewMode === 'table' ? (
                    <GeneratorResultsTable
                      siteswaps={filteredSiteswaps}
                      page={currentPage}
                      pageSize={pageSizeOf(pageSize)}
                      onSortChange={() => setPage(1)}
                    />
                  ) : (
                    <ScrollArea.Autosize mah="60vh" type="hover">
                      <Stack gap="xs" className={classes.resultList}>
                        {visibleSiteswaps.map(renderRow)}
                      </Stack>
                    </ScrollArea.Autosize>
                  )}
                </>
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
