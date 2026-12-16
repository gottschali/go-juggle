import { Select, SimpleGrid } from '@mantine/core'
import {
  DEFAULT_LIMIT,
  defaultGeneratorFilters,
  formatLimit,
  generatorFilterCount,
  LIMIT_OPTIONS,
  type GeneratorFilters,
} from '../lib/generatorFilters'
import { MAX_INTERFACE_LENGTH } from '../lib/passingInterface'
import { RHYTHMS } from '../lib/polyrhythm'
import { FilterDialog } from './filters/FilterDialog'
import { FilterModeRadio } from './filters/FilterModeRadio'
import { HeightFilter } from './filters/HeightFilter'
import { PassingInterfaceInput } from './filters/PassingInterfaceInput'
import { MultiplexInput } from './MultiplexInput'
import { Term } from './Term'
import { useTranslation } from 'react-i18next'

const EVEN = 'even'

interface GeneratorFilterDialogProps {
  opened: boolean
  onClose: () => void
  value: GeneratorFilters
  onChange: (value: GeneratorFilters) => void
  /** The height range the generator searches, which the throw chips span. */
  minHeight: number
  maxHeight: number
}

/**
 * The Siteswap Generator's filters: throw heights, the kinds of pattern to
 * keep (sync ones among them), a four-handed passing interface (which sets
 * the period), the multiplex size and the result limit. Props, period and height
 * range stay on the page, since every search needs them. Reset puts back
 * the generator's defaults (prime only, no repeats). For filtering tricks
 * already in a library, PatternFilterFields
 * in the trick table's dialog is the one to use.
 */
export function GeneratorFilterDialog({
  opened,
  onClose,
  value,
  onChange,
  minHeight,
  maxHeight,
}: GeneratorFilterDialogProps) {
  const { t } = useTranslation()
  const set = (patch: Partial<GeneratorFilters>) => onChange({ ...value, ...patch })
  return (
    <FilterDialog
      opened={opened}
      onClose={onClose}
      title={t('generator.generatorFilters', 'Generator filters')}
      onReset={() => onChange(defaultGeneratorFilters)}
      canReset={generatorFilterCount(value) > 0}
    >
      {/* No reset of its own: the dialog's resets the filters together. */}
      <HeightFilter
        min={minHeight}
        max={maxHeight}
        states={value.heights}
        onSetState={(h, s) => set({ heights: { ...value.heights, [h]: s } })}
      />
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="lg" verticalSpacing="xs">
        <FilterModeRadio
          label={
            <Term id="prime" link={false}>
              {t('shared.prime', 'Prime')}
            </Term>
          }
          value={value.prime}
          onChange={(prime) => set({ prime })}
          inline
        />
        <FilterModeRadio
          label={
            <Term id="excited" link={false}>
              {t('shared.excited', 'Excited')}
            </Term>
          }
          value={value.excited}
          onChange={(excited) => set({ excited })}
          inline
        />
        <FilterModeRadio
          label={
            <Term id="monorb" link={false}>
              {t('generator.singleOrbit', 'Single orbit')}
            </Term>
          }
          value={value.orbit}
          onChange={(orbit) => set({ orbit })}
          inline
        />
        <FilterModeRadio
          label={
            <Term id="repeated" link={false}>
              {t('generator.repeats', 'Repeats')}
            </Term>
          }
          value={value.repeated}
          onChange={(repeated) => set({ repeated })}
          inline
        />
        <FilterModeRadio
          label={
            <Term id="sync" link={false}>
              {t('shared.sync', 'Sync')}
            </Term>
          }
          value={value.sync}
          onChange={(sync) => set({ sync })}
          inline
        />
      </SimpleGrid>
      <PassingInterfaceInput
        value={value.passing}
        onChange={(passing) => set({ passing, rhythm: '' })}
        maxLength={MAX_INTERFACE_LENGTH}
      />
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="lg">
        <Select
          label={t('shared.rhythm2', 'Rhythm')}
          description={t(
            'generator.chooseAPolyrhythmOrLetBothHandsThrowAt',
            'Choose a polyrhythm or let both hands throw at the same rate',
          )}
          data={[
            { value: EVEN, label: t('generator.bothHandsAlike', 'Both hands alike') },
            ...RHYTHMS.map((rhythm) => ({ value: rhythm, label: rhythm })),
          ]}
          value={value.rhythm || EVEN}
          onChange={(choice) =>
            set(choice && choice !== EVEN ? { rhythm: choice, passing: '' } : { rhythm: '' })
          }
          allowDeselect={false}
        />
        <MultiplexInput value={value.multiplex} onChange={(multiplex) => set({ multiplex })} />
        <Select
          label={t('generator.resultLimit', 'Result limit')}
          description={t(
            'generator.stopTheSearchOnceItHasFoundThisMany',
            'Stop the search once it has found this many patterns',
          )}
          data={LIMIT_OPTIONS.map((v) => ({ value: v, label: formatLimit(v) }))}
          value={value.limit}
          onChange={(limit) => set({ limit: limit ?? DEFAULT_LIMIT })}
          allowDeselect={false}
        />
      </SimpleGrid>
    </FilterDialog>
  )
}
