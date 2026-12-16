import {
  ActionIcon,
  Alert,
  Button,
  Group,
  Paper,
  ScrollArea,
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
import { useMemo, useState } from 'react'
import type { GenerateParams } from '../api/siteswap'
import type { GeneratedSiteswap } from '../api/types'
import { lastGeneratorRun, useGeneratorStream } from '../hooks/useGeneratorStream'
import { useNumberDraft } from '../hooks/useNumberDraft'
import { useUrlState } from '../lib/urlState'
import { throwToChar } from '../lib/siteswapNotation'
import { FilterRange } from './filters/FilterRange'
import { FilterSearch } from './filters/FilterSearch'
import { heightStatesToParams, paramsToHeightStates } from '../lib/heightStates'
import {
  formatLimit,
  generatorFilterCount,
  generatorFilterSpec,
  generatorFilterSummary,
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
import { PAGE_SIZES, pageCountOf, pageSizeOf, pageSliceOf } from '../lib/paging'
import { serializeSorters } from '../lib/sortOrder'
import { SaveSiteswapsToListModal } from './SaveSiteswapsToListModal'
import { useCurrentUser } from '../hooks/useCurrentUser'
import classes from './SiteswapGeneratorPanel.module.css'
import { dangerColor, infoColor, warningColor } from '../colors'
import { useTranslation } from 'react-i18next'
import { lowercaseFirst } from '../lib/translationText'

/** The results table's sort until one is chosen. */
const RESULTS_SORT = { columnAccessor: 'notation', direction: 'asc' } as const

/**
 * The longest period the browser generates: 11 beats, or 5 when sync
 * patterns are wanted, whose 5 pairs take vanilla patterns of 10 beats.
 */
const MAX_PERIOD = 11
const MAX_SYNC_PERIOD = 5
/** The most cycles of a polyrhythm the browser generates. */
const MAX_CYCLES = 3

export default function SiteswapGeneratorPanel() {
  const { t } = useTranslation()
  // Every setting is in the address, so back from a pattern, a reload and
  // Share all come back to the same search (src/lib/urlState.ts).
  const [propsValue, setPropsValue] = useUrlState('generatorProps')
  const [heightRange, setHeightRange] = useUrlState('generatorHeight')
  const [periodRange, setPeriodRange] = useUrlState('generatorPeriod')
  const [modes, setModes] = useUrlState('generatorModes')
  const [exclude, setExclude] = useUrlState('generatorExclude')
  const [must, setMust] = useUrlState('generatorMust')
  const [multiplex, setMultiplex] = useUrlState('generatorMultiplex')
  const [multiplexShown, changeMultiplex] = useNumberDraft(multiplex, (n) => void setMultiplex(n))
  const [limit, setLimit] = useUrlState('generatorLimit')
  const [passing, setPassing] = useUrlState('generatorPassing')
  const [rhythm, setRhythm] = useUrlState('rhythm')
  const passingInterface = rhythm ? '' : passing
  const filters: GeneratorFilters = useMemo(
    () => ({
      ...modes,
      heights: paramsToHeightStates(exclude ?? '', must ?? ''),
      multiplex: multiplexShown,
      limit,
      passing: passingInterface,
      rhythm,
    }),
    [modes, exclude, must, multiplexShown, limit, passingInterface, rhythm],
  )
  const setFilters = (next: GeneratorFilters) => {
    const { prime, excited, orbit, repeated, sync } = next
    void setModes({ prime, excited, orbit, repeated, sync })
    const { excludeHeights, mustHeights } = heightStatesToParams(next.heights)
    void setExclude(excludeHeights || null)
    void setMust(mustHeights || null)
    if (next.multiplex !== multiplexShown) changeMultiplex(next.multiplex)
    void setLimit(next.limit)
    void setPassing(next.passing)
    void setRhythm(next.rhythm)
  }
  const [filtersOpened, setFiltersOpened] = useState(false)
  const [sorters, setSorters] = useUrlState('generatorSorters')
  const [search, setSearch] = useUrlState('search')
  const [regexMode, setRegexMode] = useUrlState('regex')
  const [viewMode, setViewMode] = useUrlState('generatorView')
  const [page, setPage] = useUrlState('page')
  const [pageSize, setPageSize] = useUrlState('generatorPageSize')
  const [tableSort, setTableSort] = useUrlState('sort', RESULTS_SORT)

  const [heightLow, rawHeightHigh] = heightRange
  // A max height below the prop count can never be juggled (generator.go
  // rejects it): derive the effective top instead of storing it, so props
  // changes can't leave heightRange briefly infeasible.
  const heightHigh = Math.max(rawHeightHigh, propsValue)
  // Asking for sync patterns lowers the longest period, so clamp rather than store.
  const withSync = filters.sync !== 'exclude'
  const maxPeriod = rhythm ? MAX_CYCLES : withSync ? MAX_SYNC_PERIOD : MAX_PERIOD
  // The interface supplies one symbol per beat, so its length fixes the period.
  const periodHigh = passingInterface
    ? passingInterface.length
    : Math.min(periodRange[1], maxPeriod)
  const periodLow = passingInterface ? periodHigh : Math.min(periodRange[0], periodHigh)
  // Polyrhythms are generated without multiplex throws.
  const parsedMultiplex = rhythm ? 1 : Number(filters.multiplex)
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
      // Sync patterns have no four-handed interface.
      filter: generatorFilterSpec(passingInterface ? { ...filters, sync: 'exclude' } : filters),
      sorters: serializeSorters(sorters),
      multiplex: parsedMultiplex,
      rhythm: rhythm || undefined,
      limit: Number(limit),
      passingInterface: passingInterface || undefined,
    } satisfies GenerateParams
  }, [
    hasValidInputs,
    passingInterface,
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

  // Back on the generator with the settings of the last search, its results show again.
  const [submittedParams, setSubmittedParams] = useState<GenerateParams | null>(() =>
    lastGeneratorRun(currentParams) ? currentParams : null,
  )
  const [copied, setCopied] = useState(false)
  const [savingToList, setSavingToList] = useState(false)
  const meQuery = useCurrentUser()

  const generation = useGeneratorStream(submittedParams)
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
    void setPage(null)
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
    const header = t(
      'generator.generatorShareSummary',
      '{{length}} {{rhythm}}siteswaps for {{props}} props (height {{height}}, period {{period}})',
      {
        length: filteredSiteswaps.length,
        rhythm: params.rhythm ? `${params.rhythm} ` : '',
        props: params.props,
        height: params.height,
        period: params.period,
      },
    )
    return {
      title: t('generator.generatedSiteswaps', 'Generated siteswaps'),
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
    ? t('generator.foundLengthOfSiteswaps', 'Found {{length}} of {{siteswaps}} siteswaps', {
        length: filteredSiteswaps.length,
        siteswaps: siteswaps.length,
      })
    : t('generator.foundLengthSiteswaps', 'Found {{length}} siteswaps', {
        length: siteswaps.length,
      })

  return (
    <form onSubmit={handleSubmit}>
      <Stack gap="md">
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
          <PropsBallPicker value={propsValue} onChange={(n) => void setPropsValue(n)} />
          <FilterRange
            label={t('shared.heightRange', 'Height range')}
            min={0}
            max={20}
            value={[heightLow, heightHigh]}
            onChange={([lo, hi]) => void setHeightRange([lo, Math.max(hi, propsValue)])}
            format={throwToChar}
            thumbLabels={[
              t('shared.lowestThrowHeight', 'Lowest throw height'),
              t('shared.highestThrowHeight', 'Highest throw height'),
            ]}
          />

          <FilterRange
            label={rhythm ? t('generator.cycles', 'Cycles') : t('shared.period', 'Period')}
            min={1}
            max={passingInterface ? Math.max(maxPeriod, periodHigh) : maxPeriod}
            minRange={passingInterface ? 0 : 1}
            value={[periodLow, periodHigh]}
            onChange={(range) => void setPeriodRange(range)}
            disabled={Boolean(passingInterface)}
            thumbLabels={
              rhythm ? ['Fewest cycles', 'Most cycles'] : ['Shortest period', 'Longest period']
            }
            description={
              passingInterface
                ? t(
                    'generator.eachPassingInterfaceTileIsOneBeatAddOr',
                    'Each passing interface tile is one beat. Add or remove tiles in Filters to change the period.',
                  )
                : rhythm
                  ? t('generator.cyclesOfRhythmUpTo3', 'Cycles of {{rhythm}}, up to 3.', { rhythm })
                  : withSync
                    ? t(
                        'generator.syncPeriodsCountPairsOfThrowsEachTwo',
                        'Sync periods count pairs of throws, each two beats, so capped at 5.',
                      )
                    : t(
                        'generator.cappedAt11WhileGenerationRunsOnASingle',
                        "Capped at 11 while generation runs on a single core - raise once it's faster.",
                      )
            }
          />
        </SimpleGrid>

        <SortOrderInput value={sorters} onChange={(next) => void setSorters(next)} />

        <Group justify="space-between" align="center" wrap="wrap">
          <Group gap="xs" wrap="nowrap" miw={0}>
            <Button
              variant={filterCount > 0 ? 'light' : 'default'}
              leftSection={<FilterIcon size={14} />}
              onClick={() => setFiltersOpened(true)}
            >
              {filterCount > 0
                ? t('generator.filtersFilterCount', 'Filters ({{filterCount}})', { filterCount })
                : t('shared.filters', 'Filters')}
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
                {t('shared.stop', 'Stop')}
              </Button>
            ) : null}
            <Button type="submit" disabled={!currentParams || running}>
              {t('generator.generatePatterns', 'Generate patterns')}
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
            message={t(
              'generator.generatingPatternsLengthFound',
              'Generating patterns… {{length}} found',
              {
                length: siteswaps.length.toLocaleString('en-US'),
              },
            )}
          />
        ) : null}

        {error ? (
          <Alert
            color={dangerColor}
            title={t('shared.unableToGenerateNoun', 'Unable to generate {{noun}}', {
              noun: lowercaseFirst(t('shared.patterns', 'Patterns')),
            })}
          >
            {error.message}
          </Alert>
        ) : null}

        {status !== 'idle' && (status !== 'error' || siteswaps.length > 0) ? (
          <Paper radius="md" p="sm" className={classes.results}>
            <Stack gap="xs">
              <Group justify="space-between" align="center" wrap="nowrap">
                <Text size="sm" c="dimmed">
                  {running
                    ? t('generator.countLabelSoFar', '{{countLabel}} so far…', { countLabel })
                    : countLabel}
                </Text>
                {siteswaps.length > 0 ? (
                  <Group gap="xs" wrap="nowrap">
                    <Tooltip
                      label={
                        viewMode === 'list'
                          ? t('generator.tableView', 'Table view')
                          : t('generator.listView', 'List view')
                      }
                    >
                      <ActionIcon
                        className={classes.printButton}
                        aria-label={
                          viewMode === 'list'
                            ? t('generator.switchToTableView', 'Switch to table view')
                            : t('generator.switchToListView', 'Switch to list view')
                        }
                        onClick={() => void setViewMode(viewMode === 'list' ? 'table' : 'list')}
                      >
                        {viewMode === 'list' ? (
                          <TableViewIcon size={32} />
                        ) : (
                          <ListViewIcon size={32} />
                        )}
                      </ActionIcon>
                    </Tooltip>
                    <Tooltip
                      label={
                        copied
                          ? t('shared.copied2', 'Copied!')
                          : t('generator.copyResults', 'Copy results')
                      }
                    >
                      <ActionIcon
                        className={classes.printButton}
                        aria-label={t('generator.copyResults', 'Copy results')}
                        onClick={handleCopy}
                      >
                        {copied ? <DoneIcon size={32} /> : <CopyIcon size={32} />}
                      </ActionIcon>
                    </Tooltip>
                    <Tooltip label={t('generator.printResults', 'Print results')}>
                      <ActionIcon
                        className={classes.printButton}
                        aria-label={t('generator.printResults', 'Print results')}
                        onClick={() => window.print()}
                      >
                        <PrintIcon size={32} />
                      </ActionIcon>
                    </Tooltip>
                    <ShareButton content={shareResults} className={classes.printButton} />
                    {meQuery.data ? (
                      <Tooltip label={t('generator.saveToAList', 'Save to a list')}>
                        <ActionIcon
                          className={classes.printButton}
                          aria-label={t('generator.saveResultsToAList', 'Save results to a list')}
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
                  {t(
                    'generator.stoppedAtTheLimitOfLimitPatternsRaiseThe',
                    'Stopped at the limit of {{limit}} patterns - raise the result limit to search further.',
                    { limit: formatLimit(limit) },
                  )}
                </Alert>
              ) : null}

              {status === 'stopped' && !truncated ? (
                <Alert color={infoColor} py="xs">
                  {t(
                    'generator.searchStoppedEarlyTheseAreThePatterns',
                    'Search stopped early; these are the patterns found so far.',
                  )}
                </Alert>
              ) : null}

              {siteswaps.length > 0 ? (
                <FilterSearch
                  placeholder={t('generator.filterByNotation', 'Filter by notation')}
                  aria-label={t('generator.filterByNotation', 'Filter by notation')}
                  value={search}
                  onChange={(text) => void setSearch(text)}
                  error={regexError}
                  regex={{ on: regexMode, onToggle: () => void setRegexMode(!regexMode) }}
                />
              ) : null}

              {siteswaps.length === 0 ? (
                <Text size="sm">
                  {running
                    ? t('generator.searching', 'Searching…')
                    : reason ||
                      t(
                        'generator.noSiteswapsFoundMatchingTheCriteria',
                        'No siteswaps found matching the criteria.',
                      )}
                </Text>
              ) : filteredSiteswaps.length === 0 ? (
                <Text size="sm" c="dimmed">
                  {regexError
                    ? t(
                        'generator.fixTheRegularExpressionAboveToSeeMatches',
                        'Fix the regular expression above to see matches.',
                      )
                    : t('generator.noSiteswapsMatchSearch', 'No siteswaps match “{{search}}”.', {
                        search,
                      })}
                </Text>
              ) : (
                <>
                  <GeneratorResultsPager
                    total={filteredSiteswaps.length}
                    page={currentPage}
                    onPageChange={(p) => void setPage(p)}
                    pageSize={pageSize}
                    onPageSizeChange={(value) => {
                      void setPageSize(value as (typeof PAGE_SIZES)[number])
                      void setPage(null)
                    }}
                  />
                  {viewMode === 'table' ? (
                    <GeneratorResultsTable
                      siteswaps={filteredSiteswaps}
                      page={currentPage}
                      pageSize={pageSizeOf(pageSize)}
                      sort={tableSort}
                      onSortChange={(sort) => {
                        void setTableSort(sort)
                        void setPage(null)
                      }}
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
                defaultName={t(
                  'generator.valPropsHeightPeriod',
                  '{{val}}{{props}} props, height {{height}}, period {{period}}',
                  {
                    val: submittedParams.rhythm ? `${submittedParams.rhythm}, ` : '',
                    props: submittedParams.props,
                    height: submittedParams.height,
                    period: submittedParams.period,
                  },
                )}
                defaultDescription={t(
                  'generator.savedFromTheSiteswapGenerator',
                  'Saved from the Siteswap Generator.',
                )}
              />
            ) : null}
          </Paper>
        ) : null}
      </Stack>
    </form>
  )
}
