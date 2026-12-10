import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, within } from 'storybook/test'
import { DEFAULT_GRAPH_ALGORITHM_OPTIONS as defaults } from '../lib/graphAlgorithms'
import { GraphAlgorithmPanel } from './GraphAlgorithmPanel'

const states = ['111', '1101', '11001', '1011', '10101', '10011', '0111', '01101', '01011', '00111']

const meta = {
  title: 'Graph/GraphAlgorithmPanel',
  component: GraphAlgorithmPanel,
  tags: ['ai-generated'],
  args: { options: defaults, states, onChange: fn(), onRun: fn() },
} satisfies Meta<typeof GraphAlgorithmPanel>
export default meta

type Story = StoryObj<typeof meta>

/** Before anything is chosen: the list of what can be run on the graph. */
export const NothingChosen: Story = {}

/** A closed walk through every transition starts on the ground state unless told otherwise. */
export const EdgeCover: Story = {
  args: { options: { ...defaults, algorithm: 'edge-cover' } },
}

/** A closed walk through every transition is a siteswap, and says how much it repeats. */
export const EdgeCoverResult: Story = {
  args: {
    options: { ...defaults, algorithm: 'edge-cover' },
    walk: {
      walk: ['111', '1101', '111', '111'],
      throws: ['4', '2', '3'],
      closed: true,
      pattern: '423',
      repeated: 1,
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: '423' })).toBeVisible()
    await expect(canvas.getByText(/repeating 1 transition/)).toBeVisible()
  },
}

/** An open walk has no siteswap to link to: its throws, and where it starts and ends. */
export const OpenWalkResult: Story = {
  args: {
    options: { ...defaults, algorithm: 'edge-cover', open: true },
    walk: {
      walk: ['111', '1101', '10101'],
      throws: ['4', '5'],
      closed: false,
      repeated: 0,
    },
  },
}

/** A random closed walk: how many throws, and where it starts (the ground state if left empty). */
export const RandomWalk: Story = {
  args: { options: { ...defaults, algorithm: 'random-walk' } },
}

/** With no length, a closed walk takes random throws until chance brings it back to the start. */
export const RandomWalkUntilBack: Story = {
  args: { options: { ...defaults, algorithm: 'random-walk', untilBack: true } },
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText('Until it gets back to the start')).toBeChecked()
    await expect(canvas.queryByLabelText('Throws')).toBeNull()
  },
}

/** Running a random walk again gives another one; a closed walk is a siteswap to open. */
export const RandomWalkResult: Story = {
  args: {
    options: { ...defaults, algorithm: 'random-walk', steps: 3 },
    walk: {
      walk: ['111', '1101', '1011', '111'],
      throws: ['4', '3', '2'],
      closed: true,
      pattern: '432',
      repeated: 0,
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: '432' })).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Run again' })).toBeVisible()
  },
}

/** A walk can be played in the graph or stepped through by hand; here it is half way. */
export const WalkBeingPlayed: Story = {
  args: {
    ...RandomWalkResult.args,
    playback: { position: 1, length: 3, playing: true, toggle: fn(), seek: fn() },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Pause the walk' })).toBeVisible()
    await expect(canvas.getByText('1 / 3')).toBeVisible()
  },
}

/** States picked for a transition, by clicking them in the graph or from this list. */
export const TransitionThroughStates: Story = {
  args: {
    options: { ...defaults, algorithm: 'transition', states: ['111', '10101'] },
    walk: {
      walk: ['111', '1101', '10101', '1101', '111'],
      throws: ['4', '5', '1', '2'],
      closed: true,
      pattern: '4512',
      repeated: 0,
    },
  },
}

/** Patterns to join: each is shown with the throws that lead to the next. */
export const TransitionBetweenPatterns: Story = {
  args: {
    options: { ...defaults, algorithm: 'transition', source: 'patterns', patterns: ['3', '51'] },
    walk: {
      walk: ['111', '111', '1101', '10101', '1101', '111'],
      throws: ['3', '4', '5', '1', '2'],
      closed: true,
      pattern: '34512',
      repeated: 0,
      parts: [
        { kind: 'pattern', notation: '3', start: 0, end: 1 },
        { kind: 'transition', notation: '4', start: 1, end: 2 },
        { kind: 'pattern', notation: '51', start: 2, end: 4 },
        { kind: 'transition', notation: '2', start: 4, end: 5 },
      ],
    },
  },
}

/** One way: from the first pattern to the last, with no way back, so no siteswap to link to. */
export const OneWayBetweenPatterns: Story = {
  args: {
    options: {
      ...defaults,
      algorithm: 'transition',
      source: 'patterns',
      open: true,
      patterns: ['3', '51'],
    },
    walk: {
      walk: ['111', '111', '1101', '10101', '1101'],
      throws: ['3', '4', '5', '1'],
      closed: false,
      repeated: 0,
      parts: [
        { kind: 'pattern', notation: '3', start: 0, end: 1 },
        { kind: 'transition', notation: '4', start: 1, end: 2 },
        { kind: 'pattern', notation: '51', start: 2, end: 4 },
      ],
    },
  },
}

/** With nothing to join yet, Run stays off. */
export const NothingToRun: Story = {
  args: { options: { ...defaults, algorithm: 'transition' } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Run' })).toBeDisabled()
  },
}

/** While the module works; it runs in a worker, so the page stays usable. */
export const Running: Story = {
  args: { options: { ...defaults, algorithm: 'edge-cover' }, running: true },
}

/** What the module refused, in its own words. */
export const Failed: Story = {
  args: {
    options: { ...defaults, algorithm: 'edge-cover' },
    error:
      'Some states of this graph cannot get back to the others, so no walk takes every transition.',
  },
}

/** Choosing an algorithm reports the new options to the page. */
export const ChooseAnAlgorithm: Story = {
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByLabelText(/run on this graph/i))
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(await body.findByRole('option', { name: 'Shortest transition' }))
    await expect(args.onChange).toHaveBeenCalledWith(
      expect.objectContaining({ algorithm: 'transition' }),
    )
  },
}
