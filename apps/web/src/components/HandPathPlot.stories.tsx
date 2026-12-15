import { buildSim } from '@gojuggle/animator-core'
import { specFor } from '@gojuggle/animator-presets'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { cascadeInput } from '../../.storybook/msw-handlers'
import { HandPathPlot } from './HandPathPlot'

const simOf = (preset: string) =>
  buildSim(cascadeInput, { dwellBeats: 1.3, spec: specFor(cascadeInput, { preset }), tempo: 4 }).sim

const meta = {
  component: HandPathPlot,
  tags: ['ai-generated'],
  args: { sim: simOf('cascade'), tempo: 4 },
} satisfies Meta<typeof HandPathPlot>

export default meta
type Story = StoryObj<typeof meta>

/** A cascade from the front: each hand scoops, throws inward and goes round to its next catch, never still. */
export const Cascade: Story = {}

/** The statue: the raised left hand holds still, so its path is dots; the right juggles under it. */
export const StandingStill: Story = {
  args: { sim: simOf('statue') },
}

/** The same cascade from above, the front at the bottom: how far forward and back the hands go. */
export const FromAbove: Story = {
  args: { view: 'top' },
}
