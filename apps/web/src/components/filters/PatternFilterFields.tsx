import { SimpleGrid } from '@mantine/core'
import type { HeightState } from '../../lib/heightStates'
import {
  KIND_FIELDS,
  MAX_RANGE_HEIGHT,
  MIN_RANGE_HEIGHT,
  patternField,
  PROPERTY_FIELDS,
  type FlagFieldKey,
  type PatternFilter,
} from '../../lib/patternFilter'
import { FilterCompare } from './FilterCompare'
import { FilterModeRadio } from './FilterModeRadio'
import { throwToChar } from '../../lib/siteswapNotation'
import { FilterPeriod } from './FilterPeriod'
import { FilterRange } from './FilterRange'
import { HeightFilter } from './HeightFilter'
import { PatternConditions } from './PatternConditions'
import { useTranslation } from 'react-i18next'

interface PatternFilterFieldsProps {
  value: PatternFilter
  onChange: (value: PatternFilter) => void
  /** The highest throw the height chips reach. */
  maxHeight: number
}

/**
 * Every pattern filter, in the order a dialog shows them: period, height
 * range and throw heights first, then the kinds and structural facts, the multiplex size
 * and custom conditions. The trick table's advanced dialog and a session's
 * training constraints both use it, so the two look and mean the same.
 */
export function PatternFilterFields({ value, onChange, maxHeight }: PatternFilterFieldsProps) {
  const { t } = useTranslation()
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
    <>
      <FilterPeriod value={value.period} onChange={(period) => set({ period })} />
      <FilterRange
        label={t('shared.heightRange', 'Height range')}
        min={MIN_RANGE_HEIGHT}
        max={MAX_RANGE_HEIGHT}
        value={value.heightRange}
        onChange={(heightRange) => set({ heightRange })}
        format={(h) => (h === MAX_RANGE_HEIGHT ? `${throwToChar(h)}+` : throwToChar(h))}
        thumbLabels={[
          t('shared.lowestThrowHeight', 'Lowest throw height'),
          t('shared.highestThrowHeight', 'Highest throw height'),
        ]}
        description={t(
          'ui.everyThrowBetweenTheseHeightsAtTheTop',
          'Every throw between these heights. At the top, higher throws still show.',
        )}
      />
      {/* No reset of its own: the dialog's resets the filters together. */}
      <HeightFilter min={0} max={maxHeight} states={value.heights} onSetState={setHeight} />
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="lg" verticalSpacing="xs">
        {KIND_FIELDS.map(modeRadio)}
        {PROPERTY_FIELDS.map(modeRadio)}
      </SimpleGrid>
      <FilterCompare
        label={t('ui.multiplexSize', 'Multiplex size')}
        description={t(
          'ui.mostPropsOneHandThrowsAtOnce1Leaves',
          'Most props one hand throws at once; ≤ 1 leaves multiplex out',
        )}
        value={value.multiplex}
        onChange={(multiplex) => set({ multiplex })}
        min={1}
      />
      <PatternConditions value={value.custom} onChange={(custom) => set({ custom })} />
    </>
  )
}
