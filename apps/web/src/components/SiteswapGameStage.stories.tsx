import type { Meta, StoryObj } from '@storybook/react-vite'
import { SiteswapGameStage } from './SiteswapGameStage'
import type { GameState } from '../lib/siteswapGame/engine'

const threeBalls: GameState = {
  status: 'ready',
  beat: 0,
  state: '111',
  flights: [0, 1, 2].map((i) => ({ id: i, throwBeat: i - 3, landBeat: i })),
  peak: 3,
  history: '',
  required: null,
  reason: null,
  attempt: null,
  trail: { states: ['111'], throws: [] },
  discovered: [],
}

const meta = {
  component: SiteswapGameStage,
  tags: ['ai-generated'],
  args: { state: threeBalls, beat: 0 },
} satisfies Meta<typeof SiteswapGameStage>

export default meta
type Story = StoryObj<typeof meta>

/** Before the first key: the juggler at rest with the balls that are about to come down. */
export const Ready: Story = {}

/** Part way through a run: balls in flight along the animator's arcs, the throwing hand marked in the accent color. */
export const InFlight: Story = {
  args: {
    beat: 1.4,
    activeHand: 1,
    state: {
      ...threeBalls,
      status: 'playing',
      beat: 2,
      state: '101',
      history: '33',
      flights: [
        { id: 0, throwBeat: 0, landBeat: 3 },
        { id: 1, throwBeat: 1, landBeat: 4 },
        { id: 2, throwBeat: -1, landBeat: 2 },
      ],
    },
  },
}

/** A high pattern: the scale follows the tallest throw, so every arc fits the stage. */
export const HighThrows: Story = {
  args: {
    beat: 2,
    state: {
      ...threeBalls,
      status: 'playing',
      required: { throws: [7, 5, 3], loop: true },
      peak: 7,
      flights: [
        { id: 0, throwBeat: 0, landBeat: 7 },
        { id: 1, throwBeat: 1, landBeat: 6 },
        { id: 2, throwBeat: 2, landBeat: 5 },
      ],
    },
  },
}
