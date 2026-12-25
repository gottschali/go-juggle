import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, waitFor, within } from 'storybook/test'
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

/**
 * A ground state pattern as it is usually written, 531: it starts from the
 * cascade, its counts at a glance, then its orbits and states.
 */
export const Normalized: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.queryByText('Normalized')).not.toBeInTheDocument()
    await expect(canvas.getByText(/no entry or exit needed/)).toBeInTheDocument()
    await expect(canvas.getByRole('img', { name: 'Yes' })).toBeInTheDocument()
  },
}

/** An excited pattern, 51: the first lines say the throws that get in and out of it, and how to start it without them. */
export const Excited: Story = {
  args: {
    info: {
      ...exampleInfo,
      notation: '51',
      period: 2,
      is_excited: true,
      entry: '4',
      exit: '2',
      direct_starts: [{ hands: [1, 2], notation: '51' }],
      states: ['1101', '10101'],
      composition: ['51'],
      site_orbits: ['51'],
      inverse: '51',
      dual: '51',
      slides: ['(4x,2x)'],
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/enter with/)).toHaveTextContent(
      'Excited: enter with 4, exit with 2',
    )
    await expect(canvas.getByText(/Or start/)).toHaveTextContent('Or start with 51')
    await expect(
      canvas.getByRole('img', { name: /1 in the right hand, 2 in the left; the right/ }),
    ).toBeVisible()
  },
}

/** An excited sync pattern with two ways to hold the props at the start; on the Info page a button plays each. */
export const ExcitedSync: Story = {
  args: {
    info: {
      ...exampleInfo,
      flags: { Multiplex: true, Sync: true, Passing: false, Polyrhythm: false, Prechac: false },
      notation: '(4x,2)([4x4x],2x)*',
      props: 4,
      period: 4,
      max_height: 4,
      multiplex: 2,
      is_excited: true,
      entry: '([42],[4x2])',
      exit: '(2x,2)',
      direct_starts: [
        { hands: [2, 2], notation: '([4x4x],2x)(2,4x)*' },
        { hands: [3, 1], notation: '(4x,2)([4x4x],2x)*' },
      ],
      states: ['12|10', '20|11', '10|12', '11|20'],
      composition: ['(4x,2)([4x4x],2x)*'],
    },
    onPlayStart: fn(),
    playingStart: { notation: '([4x4x],2x)(2,4x)*' },
  },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Show the start of (4x,2)([4x4x],2x)*' }),
    )
    await expect(args.onPlayStart).toHaveBeenCalledWith({ notation: '(4x,2)([4x4x],2x)*' })
    await userEvent.click(canvas.getByRole('button', { name: 'Show the entry ([42],[4x2])' }))
    await expect(args.onPlayStart).toHaveBeenLastCalledWith({
      notation: '(4x,2)([4x4x],2x)*',
      entry: true,
    })
  },
}

/** A composite pattern, 51414 (51 and 414): the decomposition shows only then. */
export const Composite: Story = {
  args: {
    info: {
      ...exampleInfo,
      notation: '51414',
      period: 5,
      max_height: 5,
      is_prime: false,
      states: ['1101', '10101', '1101', '1011', '111'],
      composition: ['51', '414'],
      site_orbits: ['5', '41', '41'],
      full_period: 10,
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Decomposition')).toBeInTheDocument()
    await expect(canvas.getByRole('img', { name: 'No' })).toBeInTheDocument()
  },
}

/** In a Markdown embed (` ```siteswap-info `): the main facts as a plain list. */
export const Embed: Story = {
  args: { details: false },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument()
    await expect(canvas.getByText('Ground state')).toBeInTheDocument()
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
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Show more' }))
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
