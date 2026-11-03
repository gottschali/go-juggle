import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'
import { exampleInfo } from '../lib/landingExamples'
import { SiteswapInfoTable } from './SiteswapInfoTable'

const meta = {
  component: SiteswapInfoTable,
  tags: ['ai-generated'],
  args: { info: exampleInfo },
} satisfies Meta<typeof SiteswapInfoTable>

export default meta
type Story = StoryObj<typeof meta>

/** A pattern as it is usually written: 531's properties, states, decomposition and orbits. */
export const Normalized: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.queryByText('Normalized')).not.toBeInTheDocument()
  },
}

/**
 * A pattern written another way than usual, here a rotation of 531: the
 * table links to the usual form.
 */
export const NotNormalized: Story = {
  args: {
    info: {
      ...exampleInfo,
      notation: '153',
      states: ['1011', '111', '11001'],
      composition: ['153'],
    },
  },
  play: async ({ canvas }) => {
    const row = within(canvas.getByText('Normalized').closest('div')!)
    await expect(row.getByRole('link', { name: '531' })).toHaveAttribute(
      'href',
      '/apps/info?pattern=531',
    )
  },
}
