import { Group, Select, Switch } from '@mantine/core'
import { PROPS, type PropType, type Spin } from '@gojuggle/animator-three'
import { useTranslation } from 'react-i18next'

// The spins' names, by the name a prop type gives them (PROPS[type].spins).
const SPIN_LABELS = {
  basic: 'animator.harness.spinBasic',
  dip: 'animator.harness.spinDip',
  flat: 'animator.harness.spinFlat',
  flatFront: 'animator.harness.spinFlatFront',
  helicopter: 'animator.harness.spinHelicopter',
  normal: 'animator.harness.spinNormal',
  outsidePancake: 'animator.harness.spinOutsidePancake',
  overhead: 'animator.harness.spinOverhead',
  pancake: 'animator.harness.spinPancake',
  tumble: 'animator.harness.spinTumble',
} as const

const TURNS = [
  ['0.5', '½'],
  ['1', '1'],
  ['1.5', '1½'],
  ['2', '2'],
  ['3', '3'],
] as const

/**
 * Picks how a prop spins: one of its type's named spins (a club's helicopter,
 * a ring's pancake), how many turns, and whether it turns the other way. The
 * turns and reverse stay when another spin is picked.
 */
export function SpinPicker({
  type,
  value,
  onChange,
  name,
  labelled = false,
}: {
  type: PropType
  value: Spin
  onChange: (spin: Spin) => void
  /** What it is the spin of, for the labels: "Club", "Prop 2". */
  name: string
  /** Shows the labels over the fields, not only to screen readers. */
  labelled?: boolean
}) {
  const { t } = useTranslation()
  const spins = PROPS[type].spins ?? {}
  const picked =
    Object.entries(spins).find(
      ([, s]) => s.orient === value.orient && s.axis === value.axis,
    )?.[0] ?? null
  const label = (id: string) =>
    id in SPIN_LABELS ? t(SPIN_LABELS[id as keyof typeof SPIN_LABELS]) : id
  const spinLabel = t('animator.harness.typeSpin', { type: name })
  const turnsLabel = t('animator.harness.typeTurns', { type: name })
  return (
    <Group gap={6} align="flex-end" wrap="nowrap">
      <Select
        size="xs"
        flex={1}
        label={labelled ? spinLabel : undefined}
        aria-label={labelled ? undefined : spinLabel}
        value={picked}
        onChange={(id) => {
          if (!id) return
          const s = spins[id]
          onChange({ orient: s.orient, axis: s.axis, reverse: value.reverse, turns: value.turns })
        }}
        allowDeselect={false}
        data={Object.keys(spins).map((id) => ({ value: id, label: label(id) }))}
      />
      <Select
        size="xs"
        w={72}
        label={labelled ? t('animator.harness.turns') : undefined}
        aria-label={labelled ? undefined : turnsLabel}
        value={String(value.turns ?? 'auto')}
        disabled={!value.axis}
        onChange={(v) => v && onChange({ ...value, turns: v === 'auto' ? 'auto' : Number(v) })}
        allowDeselect={false}
        data={[
          { value: 'auto', label: t('animator.harness.turnsAuto') },
          ...TURNS.map(([v, l]) => ({ value: v, label: l })),
        ]}
      />
      <Switch
        size="xs"
        label={t('animator.harness.rev')}
        pt={4}
        checked={!!value.reverse}
        disabled={!value.axis}
        onChange={(e) => onChange({ ...value, reverse: e.currentTarget.checked })}
        aria-label={t('animator.harness.typeReverse', { type: name })}
      />
    </Group>
  )
}
