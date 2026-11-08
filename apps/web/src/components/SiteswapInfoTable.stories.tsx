import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, waitFor, within } from 'storybook/test'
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

/**
 * A polyrhythm, the 4 ball 3:2 fountain: its rhythm, its period in cycles,
 * and on hover the same pattern in sync notation.
 */
export const Polyrhythm: Story = {
  args: {
    info: {
      ...exampleInfo,
      notation: '({4,4,4},{6,6})',
      normalized: '({4,4,4},{6,6})',
      flags: { Multiplex: false, Sync: false, Passing: false, Polyrhythm: true },
      props: 4,
      period: 1,
      max_height: 6,
      states: [],
      composition: ['({4,4,4},{6,6})'],
      site_orbits: ['4,4,4', '6', '6'],
      span: 6,
      full_period: 12,
      inverse: undefined,
      polyrhythm: { fast: 3, slow: 2 },
      sync_notation: '(8,c)(0,0)(8,0)(0,c)(8,0)(0,0)',
    },
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await expect(canvas.getByText('1 cycle')).toBeInTheDocument()
    await userEvent.hover(canvas.getByText('3:2'))
    const body = within(canvasElement.ownerDocument.body)
    await waitFor(() =>
      expect(
        body.getByText('In sync notation: (8,c)(0,0)(8,0)(0,c)(8,0)(0,0)'),
      ).toBeInTheDocument(),
    )
  },
}
