import {
  ActionIcon,
  Collapse,
  Group,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Text,
  Tooltip,
  UnstyledButton,
} from '@mantine/core'
import {
  PROPS,
  type PropType,
  type Spin,
  type SpinAxis,
  type SpinDirection,
} from '@gojuggle/animator-three'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ReverseSpinIcon, SpinDetailsIcon, spinIcon } from '../icons'
import classes from './SpinPicker.module.css'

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

// Which way the prop points as it leaves the hand, in the thrower's frame.
const ORIENTS = [
  ['+z', 'animator.harness.orientFront'],
  ['-z', 'animator.harness.orientBack'],
  ['+y', 'animator.harness.orientUp'],
  ['-y', 'animator.harness.orientDown'],
  ['+x', 'animator.harness.orientOut'],
  ['-x', 'animator.harness.orientIn'],
] as const satisfies readonly (readonly [SpinDirection, string])[]
// What it turns about: across the body, upright, or front to back.
const AXES = [
  ['none', 'animator.harness.axisNone'],
  ['x', 'animator.harness.axisAcross'],
  ['y', 'animator.harness.axisUpright'],
  ['z', 'animator.harness.axisFrontBack'],
] as const
const TURNS = [
  ['0.5', '½'],
  ['1', '1'],
  ['1.5', '1½'],
  ['2', '2'],
  ['3', '3'],
] as const

const sameSpin = (a: Spin, b: Spin) => a.orient === b.orient && a.axis === b.axis
// A spin turning about `axis`: one that does not turn has no way to turn, so
// it drops the reverse, which would otherwise stay on out of reach.
const withAxis = (spin: Spin, axis: SpinAxis | undefined): Spin =>
  axis ? { ...spin, axis } : { ...spin, axis, reverse: false }
const turnsText = (n: number) => (n % 1 ? `${Math.floor(n) || ''}½` : String(n))

/**
 * Picks how a prop spins: one of its type's named spins as a tile drawn from
 * the spin (a club's helicopter, a ring's pancake), turning the other way,
 * and behind the details button how it points, what it turns about and how
 * many turns it makes. A spin set there that has no name gets a tile of its
 * own. The turns and the reverse stay when another spin is picked.
 */
export function SpinPicker({
  type,
  value,
  onChange,
  name,
}: {
  type: PropType
  value: Spin
  onChange: (spin: Spin) => void
  /** What it is the spin of, for the labels: "Club", "Prop 2". */
  name: string
}) {
  const { t } = useTranslation()
  const [details, setDetails] = useState(false)
  const spins = PROPS[type].spins ?? {}
  const named = Object.entries(spins).some(([, s]) => sameSpin(s, value))
  const label = (id: string) =>
    id in SPIN_LABELS ? t(SPIN_LABELS[id as keyof typeof SPIN_LABELS]) : id
  const turns = typeof value.turns === 'number' ? value.turns : null
  const tile = (id: string, s: Spin, text: string) => {
    const Icon = spinIcon(type, id === 'custom' ? null : id, !!value.reverse)
    const on = sameSpin(s, value)
    return (
      <UnstyledButton
        key={id}
        className={classes.tile}
        data-active={on || undefined}
        aria-pressed={on}
        onClick={() => onChange(withAxis({ ...value, orient: s.orient }, s.axis))}
      >
        <Icon size={32} />
        <Text size="xs" lh={1.2} ta="center">
          {text}
        </Text>
        {on && turns !== null && s.axis ? (
          <Text span size="xs" fw={700} className={classes.turns}>
            {turnsText(turns)}
          </Text>
        ) : null}
      </UnstyledButton>
    )
  }
  return (
    <Stack gap={6}>
      <Group justify="space-between" wrap="nowrap">
        <Text size="xs" fw={600}>
          {t('animator.harness.typeSpin', { type: name })}
        </Text>
        <Group gap={2} wrap="nowrap">
          <Tooltip label={t('animator.harness.reverseSpin')}>
            <ActionIcon
              size="md"
              variant={value.reverse ? 'filled' : 'subtle'}
              disabled={!value.axis}
              aria-pressed={!!value.reverse}
              aria-label={t('animator.harness.typeReverse', { type: name })}
              onClick={() => onChange({ ...value, reverse: !value.reverse })}
            >
              <ReverseSpinIcon size={18} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label={t('animator.harness.spinDetails')}>
            <ActionIcon
              size="md"
              variant={details ? 'light' : 'subtle'}
              aria-expanded={details}
              aria-label={t('animator.harness.typeSpinDetails', { type: name })}
              onClick={() => setDetails((d) => !d)}
            >
              <SpinDetailsIcon size={18} />
            </ActionIcon>
          </Tooltip>
        </Group>
      </Group>
      <SimpleGrid cols={3} spacing={4} verticalSpacing={4}>
        {Object.entries(spins).map(([id, s]) => tile(id, s, label(id)))}
        {named ? null : tile('custom', value, t('animator.harness.spinCustom'))}
      </SimpleGrid>
      <Collapse expanded={details}>
        <Stack gap={4} pt={4}>
          <Text size="xs" c="dimmed">
            {t('animator.harness.spinPoints')}
          </Text>
          <SegmentedControl
            size="xs"
            fullWidth
            value={value.orient}
            onChange={(v) => onChange({ ...value, orient: v as SpinDirection })}
            data={ORIENTS.map(([v, k]) => ({ value: v, label: t(k) }))}
          />
          <Text size="xs" c="dimmed">
            {t('animator.harness.spinTurnsAbout')}
          </Text>
          <SegmentedControl
            size="xs"
            fullWidth
            value={value.axis ?? 'none'}
            onChange={(v) => onChange(withAxis(value, v === 'none' ? undefined : (v as SpinAxis)))}
            data={AXES.map(([v, k]) => ({ value: v, label: t(k) }))}
          />
          <Tooltip label={t('animator.harness.turnsHint')} multiline w={240} position="top-start">
            <Text size="xs" c="dimmed" style={{ alignSelf: 'flex-start' }}>
              {t('animator.harness.turns')}
            </Text>
          </Tooltip>
          <SegmentedControl
            size="xs"
            fullWidth
            disabled={!value.axis}
            aria-label={t('animator.harness.typeTurns', { type: name })}
            value={String(value.turns ?? 'auto')}
            onChange={(v) => onChange({ ...value, turns: v === 'auto' ? 'auto' : Number(v) })}
            data={[
              { value: 'auto', label: t('animator.harness.turnsAuto') },
              ...TURNS.map(([v, l]) => ({ value: v, label: l })),
            ]}
          />
        </Stack>
      </Collapse>
    </Stack>
  )
}
