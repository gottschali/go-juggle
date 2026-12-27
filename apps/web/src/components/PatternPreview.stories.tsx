import type { Meta, StoryObj } from '@storybook/react-vite'
import { PROP_SPINS } from '@gojuggle/animator-core'
import { ANIMATOR_DEFAULTS } from '../lib/animatorSettings'
import { PatternPreview } from './PatternPreview'

const meta = {
  component: PatternPreview,
  tags: ['ai-generated'],
  args: { pattern: '3', heights: [3], size: 220 },
} satisfies Meta<typeof PatternPreview>

export default meta
type Story = StoryObj<typeof meta>

/** On a card or in a table: the balls and hands only. */
export const Balls: Story = {}

/** A club trick's preview: the clubs turn end over end, a single on a 3. */
export const Clubs: Story = { args: { prop: 'club' } }

/** A ring trick's preview: the rings fly face to the side. */
export const Rings: Story = { args: { prop: 'ring' } }

/** Rings thrown in pancakes: flat in the hand, turned over in the air. */
export const RingPancakes: Story = {
  args: {
    prop: 'ring',
    heights: undefined,
    motion: { ...ANIMATOR_DEFAULTS, spin: PROP_SPINS.ring.pancake },
  },
}

/** A large preview, at the top of a trick's page: a stick figure juggles, its arms reaching to the hands. */
export const WithFigure: Story = { args: { figure: true } }

/** A higher pattern on clubs, with the figure: the 5s turn twice. */
export const ClubsWithFigure: Story = {
  args: { pattern: '531', heights: [5, 3, 1], prop: 'club', figure: true },
}

/** From Siteswap Info's play button: 561 begins with three balls in the right hand and one in the left, then goes on. */
export const FromStart: Story = { args: { pattern: '561', heights: [5, 6, 1], start: 1 } }
