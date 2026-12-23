import { Group, Stack, Text, Title } from '@mantine/core'
import type { Meta, StoryObj } from '@storybook/react-vite'
import {
  AsyncIcon,
  CompositeIcon,
  ExcitedIcon,
  FractionalThrowIcon,
  GoJuggleIcon,
  GroundStateIcon,
  InverseIcon,
  LadderIcon,
  MultiplexIcon,
  OrbitIcon,
  PolyrhythmIcon,
  SprungIcon,
  PrimeIcon,
  StateGraphIcon,
  StateIcon,
  SyncIcon,
  TransitionIcon,
  ValidTermIcon,
  BallPropIcon,
  BouncePropIcon,
  ClubPropIcon,
  DiaboloPropIcon,
  HoopPropIcon,
  type IconProps,
  OtherPropIcon,
  PlatePropIcon,
  PoiPropIcon,
  RingPropIcon,
  SiteswapToolsIcon,
  TrailsIcon,
} from '../icons'
import { PropCountIcon } from './PropCountIcon'
import { useTranslation } from 'react-i18next'
import { noun } from '../lib/noun'

const props = [
  ['Balls', BallPropIcon],
  ['Clubs', ClubPropIcon],
  ['Rings', RingPropIcon],
  ['Diabolo', DiaboloPropIcon],
  ['Poi', PoiPropIcon],
  ['Hoop', HoopPropIcon],
  ['Bounce', BouncePropIcon],
  ['Plates', PlatePropIcon],
  ['Other', OtherPropIcon],
] as const

const concepts = [
  ['State', StateIcon],
  ['Ground state', GroundStateIcon],
  ['Excited', ExcitedIcon],
  ['Transition', TransitionIcon],
  ['Prime', PrimeIcon],
  ['Composite', CompositeIcon],
  ['Async', AsyncIcon],
  ['Sync', SyncIcon],
  ['Orbit', OrbitIcon],
  ['Multiplex', MultiplexIcon],
  ['Fractional throw', FractionalThrowIcon],
  ['Polyrhythm', PolyrhythmIcon],
  ['Sprung', SprungIcon],
  ['Ladder', LadderIcon],
  ['Graph', StateGraphIcon],
  ['Valid', ValidTermIcon],
  ['Inverse', InverseIcon],
] as const

const counts = [1, 2, 3, 4, 5, 6, 7, 8, 9, 12]

interface Args {
  size: number
  weight: NonNullable<IconProps['weight']>
}

const meta = {
  tags: ['ai-generated'],
  args: { size: 48, weight: 'regular' },
  argTypes: {
    size: { control: { type: 'range', min: 16, max: 128, step: 8 } },
    weight: { control: 'inline-radio', options: ['thin', 'light', 'regular', 'bold'] },
  },
} satisfies Meta<Args>

export default meta
type Story = StoryObj<Args>

/**
 * The app's own icons, drawn for what Phosphor has no icon of: the juggling
 * props (Other is Phosphor's triangle), the siteswap tools' pocket knife,
 * the Go Juggle mark, the animator's orbits toggle (a brush painting a
 * throw's arc), and a trick's prop count. The drawn strokes
 * that follow `weight` like Phosphor's icons; the prop count is solid dots,
 * one to nine and an asterisk from ten on, and ignores it.
 */
export const All: Story = {
  render: function Render({ size, weight }) {
    const { t } = useTranslation()
    return (
      <Stack gap="lg">
        <Title order={4}>{noun('prop', 2, 'title')}</Title>
        <Group gap="lg">
          {props.map(([label, PropIcon]) => (
            <Stack key={label} gap={4} align="center">
              <PropIcon size={size} weight={weight} aria-hidden />
              <Text size="sm">{label}</Text>
            </Stack>
          ))}
        </Group>
        <Title order={4}>{t('app.siteswapTools')}</Title>
        <SiteswapToolsIcon size={size} weight={weight} aria-hidden />
        <Title order={4}>{t('common.goJuggle')}</Title>
        <GoJuggleIcon size={size} weight={weight} aria-hidden />
        <Title order={4}>{t('animator.harness.traces')}</Title>
        <TrailsIcon size={size} weight={weight} aria-hidden />
        <Title order={4}>{t('common.propCount')}</Title>
        <Group gap="lg">
          {counts.map((count) => (
            <Stack key={count} gap={4} align="center">
              <PropCountIcon count={count} size={size} />
              <Text size="sm">{count}</Text>
            </Stack>
          ))}
        </Group>
      </Stack>
    )
  },
}

/**
 * The siteswap concepts, as the Lexicon and the glossary's tooltips show them:
 * a circle is a state, a solid dot a prop, an arrow a throw. Graph, Valid and
 * Inverse are Phosphor's own.
 */
export const Concepts: Story = {
  render: ({ size, weight }) => (
    <Group gap="lg">
      {concepts.map(([label, ConceptIcon]) => (
        <Stack key={label} gap={4} align="center">
          <ConceptIcon size={size} weight={weight} aria-hidden />
          <Text size="sm">{label}</Text>
        </Stack>
      ))}
    </Group>
  ),
}
