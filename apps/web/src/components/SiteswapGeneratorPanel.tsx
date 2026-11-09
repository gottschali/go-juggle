import {
  ActionIcon,
  Alert,
  Button,
  Group,
  Paper,
  ScrollArea,
  Select,
  SimpleGrid,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core'
import {
  CopyIcon,
  DoneIcon,
  FilterIcon,
  ListViewIcon,
  PrintIcon,
  SaveToListIcon,
  TableViewIcon,
} from '../icons'
import type { FormEvent } from 'react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { GenerateParams } from '../api/siteswap'
import type { GeneratedSiteswap } from '../api/types'
import { useGeneratorStream } from '../hooks/useGeneratorStream'
import { throwToChar } from '../lib/siteswapNotation'
import { FilterRange } from './filters/FilterRange'
import { FilterSearch } from './filters/FilterSearch'
import { heightStatesToParams, paramsToHeightStates } from '../lib/heightStates'
import {
  defaultGeneratorFilters,
  formatLimit,
  generatorFilterCount,
  generatorFilterSpec,
  generatorFilterSummary,
  LIMIT_OPTIONS,
  parseGeneratorFilterSpec,
  type GeneratorFilters,
} from '../lib/generatorFilters'
import { GeneratorFilterDialog } from './GeneratorFilterDialog'
import { SiteswapLink } from './SiteswapLink'
import { compilePatternQuery } from '../lib/search'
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
import { dangerColor, infoColor, warningColor } from '../colors'

type ViewMode = 'list' | 'table'

/** The generator's filters as the address bar carries them; defaults where it doesn't. */
function filtersFromSearchParams(params: URLSearchParams): GeneratorFilters {
  const exclude = params.get('exclude')
  const must = params.get('must')
  const limit = params.get('limit')
  return {
    ...parseGeneratorFilterSpec(params.get('filter')),
    heights:
      exclude === null && must === null
        ? defaultGeneratorFilters.heights
        : paramsToHeightStates(exclude ?? '', must ?? ''),
    multiplex: params.get('multiplex') ?? defaultGeneratorFilters.multiplex,
    limit: limit !== null && LIMIT_OPTIONS.includes(limit) ? limit : defaultGeneratorFilters.limit,
  }
}

/** Parses "3-5" style range strings from the URL; falls back on any mismatch. */
function parseRangeParam(value: string | null, fallback: [number, number]): [number, number] {
  if (!value) return fallback
  const [lo, hi] = value.split('-').map(Number)
  return Number.isFinite(lo) && Number.isFinite(hi) ? [lo, hi] : fallback
}

/**
 * The longest period the browser generates: 11 beats, or 5 when sync
 * patterns are wanted, whose 5 pairs take vanilla patterns of 10 beats.
 */
const MAX_PERIOD = 11
const MAX_SYNC_PERIOD = 5
/** The most cycles of a polyrhythm the browser generates. */
const MAX_CYCLES = 3

/** The rhythms the generator offers: the faster hand's throws to the slower's. */
const RHYTHMS = ['2:1', '3:1', '3:2', '4:1', '4:3', '5:2', '5:3', '5:4']
const EVEN = 'even'

export default function SiteswapGeneratorPanel() {
  const [searchParams, setSearchParams] = useSearchParams()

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
  const [filters, setFilters] = useState<GeneratorFilters>(() =>
    filtersFromSearchParams(searchParams),
  )
  // A rhythm, 3:2, generates its polyrhythms; none, vanilla (and sync) patterns.
  const [rhythm, setRhythm] = useState(() => {
    const r = searchParams.get('rhythm')
    return r && RHYTHMS.includes(r) ? r : ''
  })
  const [filtersOpened, setFiltersOpened] = useState(false)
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
  // Asking for sync patterns lowers the longest period, so clamp rather than store.
  const withSync = filters.sync !== 'exclude'
  const maxPeriod = rhythm ? MAX_CYCLES : withSync ? MAX_SYNC_PERIOD : MAX_PERIOD
  const periodHigh = Math.min(periodRange[1], maxPeriod)
  const periodLow = Math.min(periodRange[0], periodHigh)
  // Polyrhythms are generated without multiplex throws.
  const parsedMultiplex = rhythm ? 1 : Number(filters.multiplex)
  const { limit } = filters
  const filterCount = generatorFilterCount(filters)
  const filterSummary = generatorFilterSummary(filters)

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

    const { excludeHeights, mustHeights } = heightStatesToParams(filters.heights)

    return {
      props: propsValue,
      height: `${heightLow}-${heightHigh}`,
      period: `${periodLow}-${periodHigh}`,
      excludeHeights,
      mustHeights,
      filter: generatorFilterSpec(filters),
      sorters: serializeSorters(sorters),
      multiplex: parsedMultiplex,
      rhythm: rhythm || undefined,
      limit: Number(limit),
    } satisfies GenerateParams
  }, [
    hasValidInputs,
    rhythm,
    filters,
    heightHigh,
    heightLow,
    limit,
    parsedMultiplex,
    periodHigh,
    periodLow,
    propsValue,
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
    if (currentParams.rhythm) next.set('rhythm', currentParams.rhythm)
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

  // The trick table's search, so the same text finds the same patterns. An
  // invalid regex while typing is surfaced on the input instead of being
  // swallowed, so a broken pattern doesn't silently look like "no filter".
  const query = useMemo(
    () => compilePatternQuery({ text: search, regex: regexMode }),
    [search, regexMode],
  )
  const regexError = query.error

  // Client-side text filter over the already-generated results: never
  // triggers a regeneration, just narrows what's displayed.
  const filteredSiteswaps = useMemo(
    () => (search ? siteswaps.filter((s) => query.matches(s.notation)) : siteswaps),
    [siteswaps, search, query],
  )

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
      `${filteredSiteswaps.length} ${params.rhythm ? `${params.rhythm} ` : ''}siteswaps for ${params.props} props ` +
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
          <FilterRange
            label="Height range"
            min={0}
            max={20}
            value={[heightLow, heightHigh]}
            onChange={([lo, hi]) => setHeightRange([lo, Math.max(hi, propsValue)])}
            format={throwToChar}
            thumbLabels={['Lowest throw height', 'Highest throw height']}
          />

          <FilterRange
            label={rhythm ? 'Cycles' : 'Period'}
            min={1}
            max={maxPeriod}
            minRange={1}
            value={[periodLow, periodHigh]}
            onChange={setPeriodRange}
            thumbLabels={
              rhythm ? ['Fewest cycles', 'Most cycles'] : ['Shortest period', 'Longest period']
            }
            description={
              rhythm
                ? `Cycles of ${rhythm}, up to 3.`
                : withSync
                  ? 'Sync periods count pairs of throws, each two beats, so capped at 5.'
                  : "Capped at 11 while generation runs on a single core - raise once it's faster."
            }
          />
          <Select
            label="Rhythm"
            description={
              rhythm
                ? 'Polyrhythms: heights are their whole values, and no multiplex throws.'
                : 'Both hands at one rate, or a polyrhythm.'
            }
            data={[
              { value: EVEN, label: 'Both hands alike' },
              ...RHYTHMS.map((r) => ({ value: r, label: r })),
            ]}
            value={rhythm || EVEN}
            onChange={(value) => setRhythm(value && value !== EVEN ? value : '')}
            allowDeselect={false}
          />
        </SimpleGrid>

        <SortOrderInput value={sorters} onChange={setSorters} />

        <Group justify="space-between" align="center" wrap="wrap">
          <Group gap="xs" wrap="nowrap" miw={0}>
            <Button
              variant={filterCount > 0 ? 'light' : 'default'}
              leftSection={<FilterIcon size={14} />}
              onClick={() => setFiltersOpened(true)}
            >
              {filterCount > 0 ? `Filters (${filterCount})` : 'Filters'}
            </Button>
            {filterSummary.length > 0 ? (
              <Text size="xs" c="dimmed">
                {filterSummary.join(' · ')}
              </Text>
            ) : null}
          </Group>
          <Group gap="xs" ml="auto">
            {running ? (
              <Button variant="default" onClick={stop}>
                Stop
              </Button>
            ) : null}
            <Button type="submit" disabled={!currentParams || running}>
              Generate patterns
            </Button>
          </Group>
        </Group>

        <GeneratorFilterDialog
          opened={filtersOpened}
          onClose={() => setFiltersOpened(false)}
          value={filters}
          onChange={setFilters}
          minHeight={heightLow}
          maxHeight={heightHigh}
        />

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
                <FilterSearch
                  placeholder="Filter by notation"
                  aria-label="Filter by notation"
                  value={search}
                  onChange={setSearch}
                  error={regexError}
                  regex={{ on: regexMode, onToggle: () => setRegexMode((v) => !v) }}
                />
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
                defaultName={`${submittedParams.rhythm ? `${submittedParams.rhythm}, ` : ''}${submittedParams.props} props, height ${submittedParams.height}, period ${submittedParams.period}`}
                defaultDescription="Saved from the Siteswap Generator."
              />
            ) : null}
          </Paper>
        ) : null}
      </Stack>
    </form>
  )
}
