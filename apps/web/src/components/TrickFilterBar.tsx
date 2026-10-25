import { Button, Group, MultiSelect, SimpleGrid, Text } from '@mantine/core'
import { useMemo, useState } from 'react'
import type { Tag } from '../api/types'
import { FilterIcon, ResetIcon } from '../icons'
import type { HeightState } from '../lib/heightStates'
import {
  emptyPatternFilter,
  KIND_FIELDS,
  patternField,
  patternFilterCount,
  PROPERTY_FIELDS,
  type FlagFieldKey,
  type PatternFilter,
} from '../lib/patternFilter'
import { compilePatternQuery, looseOptionsFilter } from '../lib/search'
import {
  advancedFilterCount,
  emptyTrickFilter,
  isFiltering,
  MAX_DIFFICULTY,
  MIN_DIFFICULTY,
  type TrickFilter,
} from '../lib/trickFilter'
import { FilterCompare } from './filters/FilterCompare'
import { FilterDialog } from './filters/FilterDialog'
import { FilterModeRadio } from './filters/FilterModeRadio'
import { FilterPeriod } from './filters/FilterPeriod'
import { FilterRange } from './filters/FilterRange'
import { FilterSearch } from './filters/FilterSearch'
import { HeightFilter } from './filters/HeightFilter'
import { PatternConditions } from './filters/PatternConditions'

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
 * What a table of tricks is narrowed by: search, prop count, tag and
 * difficulty at hand, and the pattern filters (kinds, period, multiplex,
 * throw heights, custom conditions) a click away in the advanced dialog.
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
  const [advancedOpened, setAdvancedOpened] = useState(false)
  const set = (patch: Partial<TrickFilter>) => onChange({ ...filter, ...patch })
  const advanced = advancedFilterCount(filter)
  const searchError = useMemo(
    () => compilePatternQuery({ text: filter.search, regex: filter.regex }).error,
    [filter.search, filter.regex],
  )
  return (
    <Group gap="sm" align="flex-end" wrap="wrap">
      <FilterSearch
        size="xs"
        label="Search"
        placeholder={filter.regex ? 'Regular expression' : 'Name or siteswap'}
        value={filter.search}
        onChange={(search) => set({ search })}
        error={searchError}
        regex={{ on: filter.regex, onToggle: () => set({ regex: !filter.regex }) }}
        w={240}
        data-autofocus
        data-tour="trick-search"
      />
      <MultiSelect
        size="xs"
        label="Props"
        placeholder={filter.props.length ? undefined : 'Any'}
        data={propOptions.map((n) => ({ value: String(n), label: String(n) }))}
        value={filter.props.map(String)}
        onChange={(values) => set({ props: values.map(Number) })}
        w={140}
        clearable
      />
      <MultiSelect
        size="xs"
        label="Tags"
        placeholder={filter.tagIds.length ? undefined : 'Any'}
        data={tags.map((t) => ({ value: t.id, label: t.name }))}
        value={filter.tagIds}
        onChange={(tagIds) => set({ tagIds })}
        w={200}
        searchable
        filter={looseOptionsFilter}
        clearable
      />
      <div style={{ width: 170, paddingBottom: 6 }}>
        <FilterRange
          size="xs"
          label="Difficulty"
          min={MIN_DIFFICULTY}
          max={MAX_DIFFICULTY}
          value={filter.difficulty}
          onChange={(difficulty) => set({ difficulty })}
        />
      </div>
      <Button
        size="xs"
        variant={advanced > 0 ? 'light' : 'default'}
        leftSection={<FilterIcon size={14} />}
        onClick={() => setAdvancedOpened(true)}
      >
        {advanced > 0 ? `Advanced (${advanced})` : 'Advanced'}
      </Button>
      {isFiltering(filter) ? (
        <Button
          size="xs"
          variant="subtle"
          leftSection={<ResetIcon size={14} />}
          onClick={() => onChange(emptyTrickFilter)}
        >
          Clear filters
        </Button>
      ) : null}
      <TrickAdvancedFilters
        opened={advancedOpened}
        onClose={() => setAdvancedOpened(false)}
        value={filter.pattern}
        onChange={(pattern) => set({ pattern })}
        maxHeight={maxHeight}
      />
    </Group>
  )
}

/** The pattern filters, which need the room of a dialog. */
function TrickAdvancedFilters({
  opened,
  onClose,
  value,
  onChange,
  maxHeight,
}: {
  opened: boolean
  onClose: () => void
  value: PatternFilter
  onChange: (value: PatternFilter) => void
  maxHeight: number
}) {
  const set = (patch: Partial<PatternFilter>) => onChange({ ...value, ...patch })
  const modeRadio = (key: FlagFieldKey) => {
    const field = patternField(key)
    return (
      <FilterModeRadio
        key={key}
        label={field.label}
        description={field.description}
        value={value.modes[key] ?? 'include'}
        onChange={(mode) => set({ modes: { ...value.modes, [key]: mode } })}
        inline
      />
    )
  }
  const setHeight = (height: number, state: HeightState) =>
    set({ heights: { ...value.heights, [height]: state } })
  return (
    <FilterDialog
      opened={opened}
      onClose={onClose}
      title="Filter by pattern"
      onReset={() => onChange(emptyPatternFilter)}
      canReset={patternFilterCount(value) > 0}
    >
      <FilterPeriod value={value.period} onChange={(period) => set({ period })} />
      {/* No reset of its own: the dialog's resets the pattern filters together. */}
      <HeightFilter min={0} max={maxHeight} states={value.heights} onSetState={setHeight} />
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="lg" verticalSpacing="xs">
        {KIND_FIELDS.map(modeRadio)}
        {PROPERTY_FIELDS.map(modeRadio)}
      </SimpleGrid>
      <FilterCompare
        label="Multiplex size"
        description="Most props one hand throws at once; ≤ 1 leaves multiplex out"
        value={value.multiplex}
        onChange={(multiplex) => set({ multiplex })}
        min={1}
      />
      <PatternConditions value={value.custom} onChange={(custom) => set({ custom })} />
      <Text size="xs" c="dimmed">
        These read the facts of a trick's siteswap, so a trick without one drops out while any is
        set. The filter bar still applies.
      </Text>
    </FilterDialog>
  )
}
