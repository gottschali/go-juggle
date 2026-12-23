import type { Meta, StoryObj } from '@storybook/react-vite'
import {
  ladder531,
  ladderMultiplex,
  ladderPassingZip,
  ladderSync,
  ladderThreeCount,
} from '../../.storybook/ladder-examples'
import { CausalDiagram } from './CausalDiagram'

const meta = {
  component: CausalDiagram,
  tags: ['ai-generated'],
  args: { model: ladderThreeCount },
} satisfies Meta<typeof CausalDiagram>

export default meta
type Story = StoryObj<typeof meta>

/**
 * A passing pattern, the 3-count: a row per juggler, the passes crossing
 * between them. The view passers know, and the default for passing patterns.
 */
export const Passing: Story = {}

/** A 1 is a zip: its arrow points back a beat, to the throw the other hand made just before. */
export const Zips: Story = {
  args: { model: ladderPassingZip },
}

/** A solo pattern on one row, the hands taking turns. */
export const Solo: Story = {
  args: { model: ladder531 },
}

/** Sync: both hands throw on the same beat, the right above the left; a 2 that stays in its hand is a loop. */
export const Sync: Story = {
  args: { model: ladderSync },
}

/** A multiplex node holds every throw made from it, with an arrow for each. */
export const Multiplex: Story = {
  args: { model: ladderMultiplex },
}

/** Endless: arrows come in from the left and run on to the right, fading out at the edges. */
export const Endless: Story = {
  args: { endless: true },
}
