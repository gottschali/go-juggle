import { Button, Group, MultiSelect, Text } from '@mantine/core'
import { useState } from 'react'
import type { Tag } from '../api/types'
import { FilterIcon, ResetIcon } from '../icons'
import type { HeightState } from '../lib/heightStates'
import { looseOptionsFilter } from '../lib/search'
import {
  advancedFilterCount,
  emptyTrickFilter,
  isFiltering,
  MAX_DIFFICULTY,
  MAX_PERIOD,
  MIN_DIFFICULTY,
  MIN_PERIOD,
  type TrickFilter,
} from '../lib/trickFilter'
import { FilterDialog } from './filters/FilterDialog'
import { FilterRange } from './filters/FilterRange'
import { FilterSearch } from './filters/FilterSearch'
import { HeightFilter } from './filters/HeightFilter'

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
 * difficulty at hand, and the pattern filters (period, throw heights) a
 * click away in the advanced dialog. The pattern filters are the
 * generator's, over the tricks already in the library.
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
  return (
    <Group gap="sm" align="flex-end" wrap="wrap">
      <FilterSearch
        size="xs"
        label="Search"
        placeholder="Name or siteswap"
        value={filter.search}
        onChange={(search) => set({ search })}
        w={200}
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
        filter={filter}
        onChange={onChange}
        maxHeight={maxHeight}
      />
    </Group>
  )
}

/** The pattern filters, which need the room of a dialog: period and the per-height chips. */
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
  const setHeight = (height: number, state: HeightState) =>
    onChange({ ...filter, heights: { ...filter.heights, [height]: state } })
  return (
    <FilterDialog
      opened={opened}
      onClose={onClose}
      title="Filter by pattern"
      onReset={() => onChange({ ...filter, period: emptyTrickFilter.period, heights: {} })}
      canReset={advancedFilterCount(filter) > 0}
    >
      <FilterRange
        label="Period"
        min={MIN_PERIOD}
        max={MAX_PERIOD}
        value={filter.period}
        onChange={(period) => onChange({ ...filter, period })}
        description={`How many throws the pattern has. At ${MAX_PERIOD} it keeps the longer ones too.`}
      />
      {/* No reset of its own: the dialog's resets the pattern filters together. */}
      <HeightFilter min={0} max={maxHeight} states={filter.heights} onSetState={setHeight} />
      <Text size="xs" c="dimmed">
        Both read the throws off the pattern, so they only keep tricks written as a plain siteswap:
        a trick with no siteswap, or a multiplex or synchronous one, drops out while either is set.
        The filter bar still applies.
      </Text>
    </FilterDialog>
  )
}
