import { ActionIcon, Button, Group, MultiSelect, Stack, Text, Tooltip } from '@mantine/core'
import { useMemo, useState, type ReactNode } from 'react'
import type { Tag } from '../api/types'
import { FilterIcon, ResetIcon } from '../icons'
import { emptyPatternFilter } from '../lib/patternFilter'
import { compilePatternQuery, looseOptionsFilter } from '../lib/search'
import {
  advancedFilterCount,
  emptyTrickFilter,
  isFiltering,
  MAX_DIFFICULTY,
  MIN_DIFFICULTY,
  type TrickFilter,
} from '../lib/trickFilter'
import { FilterDialog } from './filters/FilterDialog'
import { FilterRange } from './filters/FilterRange'
import { FilterSearch } from './filters/FilterSearch'
import { PatternFilterFields } from './filters/PatternFilterFields'
import { PracticeFilterFields } from './filters/PracticeFilterFields'
import { useTranslation } from 'react-i18next'

interface TrickFilterBarProps {
  filter: TrickFilter
  onChange: (filter: TrickFilter) => void
  /** The prop counts the rows actually have, offered as options. */
  propOptions: number[]
  tags: Tag[]
  /** The highest throw the rows use, so the height chips reach it. */
  maxHeight: number
}

/**
 * What a table of tricks is narrowed by: search, prop count and tag at
 * hand, and difficulty and the pattern filters (kinds, period, multiplex,
 * throw heights, custom conditions) a click away in the advanced dialog,
 * along with practice filters in the library.
 * The search and the pattern filters are the generator's, over the tricks
 * already in the library.
 */
export function TrickFilterBar({
  filter,
  onChange,
  propOptions,
  tags,
  maxHeight,
}: TrickFilterBarProps) {
  const { t } = useTranslation()
  const [advancedOpened, setAdvancedOpened] = useState(false)
  const set = (patch: Partial<TrickFilter>) => onChange({ ...filter, ...patch })
  const advanced = advancedFilterCount(filter)
  const searchError = useMemo(
    () => compilePatternQuery({ text: filter.search, regex: filter.regex }).error,
    [filter.search, filter.regex],
  )
  return (
    <>
      <TrickFilterToolbar
        advancedCount={advanced}
        onAdvanced={() => setAdvancedOpened(true)}
        onClear={() =>
          onChange({ ...emptyTrickFilter, practice: filter.practice ? {} : undefined })
        }
        canClear={
          isFiltering(filter) || Boolean(filter.practice?.record || filter.practice?.practiced)
        }
      >
        <FilterSearch
          size="xs"
          label={t('common:search', 'Search')}
          placeholder={
            filter.regex
              ? t('trick.regularExpression', 'Regular expression')
              : t('shared.nameOrSiteswap', 'Name or siteswap')
          }
          value={filter.search}
          onChange={(search) => set({ search })}
          error={searchError}
          regex={{ on: filter.regex, onToggle: () => set({ regex: !filter.regex }) }}
          flex="2 1 240px"
          data-autofocus
          data-tour="trick-search"
        />
        <TrickPropsFilter
          value={filter.props}
          options={propOptions}
          onChange={(props) => set({ props })}
        />
        <MultiSelect
          size="xs"
          label={t('shared.tags', 'Tags')}
          placeholder={filter.tagIds.length ? undefined : t('shared.any', 'Any')}
          data={tags.map((t) => ({ value: t.id, label: t.name }))}
          value={filter.tagIds}
          onChange={(tagIds) => set({ tagIds })}
          flex="1 1 200px"
          searchable
          filter={looseOptionsFilter}
          clearable
        />
      </TrickFilterToolbar>
      <TrickAdvancedFilters
        opened={advancedOpened}
        onClose={() => setAdvancedOpened(false)}
        filter={filter}
        onChange={onChange}
        maxHeight={maxHeight}
      />
    </>
  )
}

export function TrickPropsFilter({
  value,
  options,
  onChange,
}: {
  value: number[]
  options: number[]
  onChange: (value: number[]) => void
}) {
  const { t } = useTranslation()
  const counts = [...new Set([...options, ...value])].sort((a, b) => a - b)
  return (
    <MultiSelect
      size="xs"
      label={t('shared.props', 'Props')}
      placeholder={value.length ? undefined : t('shared.any', 'Any')}
      data={counts.map(String)}
      value={value.map(String)}
      onChange={(values) => onChange(values.map(Number))}
      flex="1 1 140px"
      clearable
    />
  )
}

/** Common layout and actions for library and community trick filters. */
export function TrickFilterToolbar({
  children,
  advancedCount,
  onAdvanced,
  onClear,
  canClear,
}: {
  children: ReactNode
  advancedCount: number
  onAdvanced: () => void
  onClear: () => void
  canClear: boolean
}) {
  const { t } = useTranslation()
  return (
    <Group gap="sm" align="flex-end" wrap="wrap">
      {children}
      <Group gap={4} wrap="nowrap">
        <Button
          size="xs"
          variant={advancedCount > 0 ? 'light' : 'default'}
          leftSection={<FilterIcon size={14} />}
          onClick={onAdvanced}
        >
          {advancedCount > 0
            ? t('trick.advancedCount', 'Advanced ({{advancedCount}})', { advancedCount })
            : t('shared.advanced', 'Advanced')}
        </Button>
        <Tooltip label={t('trick.clearFilters', 'Clear filters')}>
          <ActionIcon
            aria-label={t('trick.clearFilters', 'Clear filters')}
            onClick={onClear}
            disabled={!canClear}
          >
            <ResetIcon size={16} />
          </ActionIcon>
        </Tooltip>
      </Group>
    </Group>
  )
}

/** Difficulty and the pattern filters, which need the room of a dialog. */
function TrickAdvancedFilters({
  opened,
  onClose,
  filter,
  onChange,
  maxHeight,
}: {
  opened: boolean
  onClose: () => void
  filter: TrickFilter
  onChange: (filter: TrickFilter) => void
  maxHeight: number
}) {
  const { t } = useTranslation()
  return (
    <FilterDialog
      opened={opened}
      onClose={onClose}
      title={t('shared.advancedFilters', 'Advanced filters')}
      onReset={() =>
        onChange({
          ...filter,
          difficulty: emptyTrickFilter.difficulty,
          pattern: emptyPatternFilter,
          practice: filter.practice ? {} : undefined,
        })
      }
      canReset={
        advancedFilterCount(filter) > 0 ||
        Boolean(filter.practice?.record || filter.practice?.practiced)
      }
    >
      <Stack gap="xs">
        <FilterRange
          label={t('shared.difficulty', 'Difficulty')}
          min={MIN_DIFFICULTY}
          max={MAX_DIFFICULTY}
          value={filter.difficulty}
          onChange={(difficulty) => onChange({ ...filter, difficulty })}
        />
        <Text size="xs" c="dimmed">
          {t(
            'trick.aTrickWithoutADifficultyDropsOutWhile',
            'A trick without a difficulty drops out while this is narrowed.',
          )}
        </Text>
      </Stack>
      {filter.practice ? (
        <PracticeFilterFields
          value={filter.practice}
          onChange={(practice) => onChange({ ...filter, practice })}
        />
      ) : null}
      <PatternFilterFields
        value={filter.pattern}
        onChange={(pattern) => onChange({ ...filter, pattern })}
        maxHeight={maxHeight}
      />
      <Text size="xs" c="dimmed">
        {t(
          'trick.thePatternFiltersReadTheFactsOfATricks',
          "The pattern filters read the facts of a trick's siteswap, so a trick without one drops out while any is set. The filter bar still applies.",
        )}
      </Text>
    </FilterDialog>
  )
}
