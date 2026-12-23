import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, waitFor, within } from 'storybook/test'
import { SiteswapInfoTable } from './SiteswapInfoTable'
import type { SiteswapInfo } from '../api/types'

/** Siteswap Info's result for 531. */
const exampleInfo: SiteswapInfo = {
  notation: '531',
  name: '',
  valid: true,
  props: 3,
  jugglers: 1,
  period: 3,
  max_height: 5,
  is_prime: true,
  is_excited: false,
  states: ['111', '11001', '1011'],
  normalized: '531',
  is_normalized: true,
  composition: ['531'],
  site_orbits: ['51', '3'],
  span: 6,
  full_period: 6,
  multiplex: 1,
  inverse: '531',
  dual: '531',
  catches_per_period: 3,
  difficulty: 2,
}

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
      is_normalized: false,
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
 * A pattern meant for passing, the 7-club 3-count (966): odd period, passes
 * and selves, clubs for two. Its passing interface links to the generator's
 * search for the patterns compatible with it.
 */
export const PassingInterface: Story = {
  args: {
    info: { ...exampleInfo, notation: '966', props: 7, passing_interface: 'pss' },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'PSS' })).toHaveAttribute(
      'href',
      '/apps/generator?props=7&height=0-13&passing=pss&period=3-3',
    )
  },
}

/** 531 has an interface too, but with three balls it isn't a passing pattern, so none shows. */
export const NoPassingInterface: Story = {
  args: { info: { ...exampleInfo, passing_interface: 'pss' } },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText('Passing Interface')).not.toBeInTheDocument()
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
      flags: { Multiplex: false, Sync: false, Passing: false, Polyrhythm: true, Prechac: false },
      props: 4,
      period: 1,
      max_height: 6,
      states: [],
      composition: ['({4,4,4},{6,6})'],
      site_orbits: ['({4,4,4},{0,0})', '({0,0,0},{6,0})', '({0,0,0},{0,6})'],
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

/**
 * A sync pattern that is a polyrhythm, the 3:2 fountain on a grid of pairs:
 * the table links to it written as one.
 */
export const SyncPolyrhythm: Story = {
  args: {
    info: {
      ...exampleInfo,
      notation: '(8,c)(0,0)(8,0)(0,c)(8,0)(0,0)',
      normalized: '(c,8)(0,0)(0,8)(c,0)(0,8)(0,0)',
      is_normalized: false,
      flags: { Multiplex: false, Sync: true, Passing: false, Polyrhythm: false, Prechac: false },
      props: 4,
      period: 6,
      max_height: 12,
      states: [],
      composition: ['(8,c)(0,0)(8,0)(0,c)(8,0)(0,0)'],
      site_orbits: [
        '(8,0)(0,0)(8,0)(0,0)(8,0)(0,0)',
        '(0,c)(0,0)(0,0)(0,0)(0,0)(0,0)',
        '(0,0)(0,0)(0,0)(0,c)(0,0)(0,0)',
      ],
      inverse: undefined,
      polyrhythm_notation: '({4,4,4},{6,6})',
    },
  },
  play: async ({ canvas }) => {
    const row = within(canvas.getByText('As a polyrhythm').closest('div')!)
    await expect(row.getByRole('link', { name: '({4,4,4},{6,6})' })).toHaveAttribute(
      'href',
      '/apps/info?pattern=(%7B4%2C4%2C4%7D%2C%7B6%2C6%7D)',
    )
  },
}

/** A synchronous pattern whose hands can be staggered in two distinct ways. */
export const SlideToAsync: Story = {
  args: {
    info: {
      notation: '(4x,2x)',
      valid: true,
      flags: { Multiplex: false, Sync: true, Passing: false, Polyrhythm: false, Prechac: false },
      props: 3,
      period: 1,
      slides: ['3', '51'],
    },
  },
  play: async ({ canvas }) => {
    const row = within(canvas.getByText('Slide to async').closest('div')!)
    await expect(row.getByRole('link', { name: '3' })).toHaveAttribute(
      'href',
      '/apps/info?pattern=3',
    )
    await expect(row.getByRole('link', { name: '51' })).toHaveAttribute(
      'href',
      '/apps/info?pattern=51',
    )
  },
}
