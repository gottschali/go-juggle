import { ActionIcon, Button, Chip, Group, MultiSelect, Stack, Text, Tooltip } from '@mantine/core'
import { useMemo, useState, type ReactNode } from 'react'
import type { Tag } from '../api/types'
import { FilterIcon, propIcons, ResetIcon } from '../icons'
import { emptyPatternFilter } from '../lib/patternFilter'
import { propKinds, propLabels, type PropKind } from '../lib/props'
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
import { noun } from '../lib/noun'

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
          label={t('common.search')}
          placeholder={filter.regex ? t('filters.bar.regularExpression') : t('common.nameSiteswap')}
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
          label={noun('tag', 2, 'title')}
          placeholder={filter.tagIds.length ? undefined : t('filters.any')}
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
      label={noun('prop', 2, 'title')}
      placeholder={value.length ? undefined : t('filters.any')}
      data={counts.map(String)}
      value={value.map(String)}
      onChange={(values) => onChange(values.map(Number))}
      flex="1 1 140px"
      clearable
    />
  )
}

/** The prop kinds a trick is done with; a trick without a prop always matches. */
export function TrickPropKindFilter({
  value,
  onChange,
}: {
  value: PropKind[]
  onChange: (value: PropKind[]) => void
}) {
  const { t } = useTranslation()
  return (
    <div>
      <Text size="sm" fw={600} mb={4} lh={1.3}>
        {t('tricks.detail.juggledWith')}
      </Text>
      <Chip.Group
        multiple
        value={value}
        onChange={(kinds) => onChange(propKinds.filter((k) => kinds.includes(k)))}
      >
        <Group gap={6}>
          {propKinds.map((kind) => {
            const Icon = propIcons[kind]
            return (
              <Chip key={kind} value={kind} size="xs">
                <Group component="span" gap={4} wrap="nowrap">
                  <Icon size={12} aria-hidden />
                  {propLabels[kind]}
                </Group>
              </Chip>
            )
          })}
        </Group>
      </Chip.Group>
      <Text size="xs" c="dimmed" mt={4}>
        {t('filters.bar.trickWithoutProp')}
      </Text>
    </div>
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
            ? t('filters.bar.advancedAdvancedCount', { advancedCount })
            : t('common.advanced')}
        </Button>
        <Tooltip label={t('common.clearFilters')}>
          <ActionIcon aria-label={t('common.clearFilters')} onClick={onClear} disabled={!canClear}>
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
      title={t('common.advancedFilters')}
      onReset={() =>
        onChange({
          ...filter,
          propKinds: emptyTrickFilter.propKinds,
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
      <TrickPropKindFilter
        value={filter.propKinds}
        onChange={(propKinds) => onChange({ ...filter, propKinds })}
      />
      <Stack gap="xs">
        <FilterRange
          label={t('common.difficulty')}
          min={MIN_DIFFICULTY}
          max={MAX_DIFFICULTY}
          value={filter.difficulty}
          onChange={(difficulty) => onChange({ ...filter, difficulty })}
        />
        <Text size="xs" c="dimmed">
          {t('filters.bar.trickWithoutDifficulty')}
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
        {t('filters.bar.patternFiltersRead')}
      </Text>
    </FilterDialog>
  )
}
