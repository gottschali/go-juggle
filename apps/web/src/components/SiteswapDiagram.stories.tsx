import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { draftLadder } from '../lib/ladderDraft'
import {
  ladder441Full,
  ladder531,
  ladder741Full,
  ladderMultiplex,
  ladderSync,
} from '../../.storybook/ladder-examples'
import { cycleProblems } from '../lib/siteswapExplorer'
import { SiteswapDiagram } from './SiteswapDiagram'

const meta = {
  component: SiteswapDiagram,
  tags: ['ai-generated'],
  args: { model: ladder531 },
} satisfies Meta<typeof SiteswapDiagram>

export default meta
type Story = StoryObj<typeof meta>

/**
 * The ladder: a row for each hand, throws that cross running between them and
 * the ones that stay in a hand arcing over the right row or under the left.
 * The usual way to look at a pattern; the hands are what it adds over the axis.
 */
export const Ladder: Story = {
  args: { model: ladder441Full },
}

/**
 * One axis, all throws as arcs over it: the compact view for when the hands
 * do not matter, in a small space or beside other controls.
 */
export const Axis: Story = {
  args: { hands: 1 },
}

/**
 * Colouring by prop tells apart the props that share an orbit. 741 has one
 * orbit, so by orbit it is one colour; by prop its four props show, and it
 * takes the whole full period (12 beats) before they are all back.
 */
export const ByProp: Story = {
  args: { model: ladder741Full, colorBy: 'prop' },
}

/** Colouring by throw height, in the palette of the state graph. */
export const ByHeight: Story = {
  args: { model: ladder531, colorBy: 'height' },
}

/**
 * A sync pattern: both hands throw together on every other beat, and a
 * crossing throw (2x) goes between the rows.
 */
export const Sync: Story = {
  args: { model: ladderSync },
}

/**
 * A multiplex pattern: a hand throws two props at once. The beat says how many
 * props are there (2), and the throws leave and land a little apart so that
 * both can be seen.
 */
export const Multiplex: Story = {
  args: { model: ladderMultiplex, colorBy: 'prop' },
}

/**
 * Hovering a throw lights up its whole site orbit and dims the rest, so the
 * throws that follow one another stand out far apart. 531 has two orbits:
 * the 3 and the 5 with the 1.
 */
export const HoverLightsOrbit: Story = {
  play: async ({ canvasElement, userEvent }) => {
    const throws = () =>
      [...canvasElement.querySelectorAll<SVGGElement>('g[opacity]')].filter((g) =>
        g.querySelector('path'),
      )
    await expect(throws().every((g) => g.getAttribute('opacity') === '1')).toBe(true)
    await userEvent.hover(throws()[1].querySelector('path')!)
    const dimmed = throws().filter((g) => g.getAttribute('opacity') !== '1')
    await expect(dimmed.length).toBeGreaterThan(0)
    await expect(dimmed.length).toBeLessThan(throws().length)
  },
}

/**
 * Picking beats, as the pattern editor does: the beats are buttons, picked
 * ones are numbered in the order they were picked.
 */
export const PickBeats: Story = {
  args: {
    model: draftLadder([5, 3, 1]),
    hands: 1,
    selection: [0, 2],
    onPickSite: fn(),
  },
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Beat 2' }))
    await expect(args.onPickSite).toHaveBeenCalledWith(1)
    await expect(canvas.getByText('#1')).toBeVisible()
    await expect(canvas.getByText('#2')).toBeVisible()
  },
}

/**
 * A sequence that is not a siteswap, drawn from its heights: throws that land
 * together are red and a beat nothing lands on is marked with a ?. The game
 * shows this after a run ends on a clash.
 */
export const NotASiteswap: Story = {
  args: {
    model: draftLadder([7, 7, 6]),
    hands: 1,
    colorBy: 'height',
    problems: cycleProblems([7, 7, 6]),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('?')).toBeVisible()
  },
}

/**
 * The ladder wrapped around, one beat after the other on a ring and a throw
 * past the last landing on the first again: the permutation circle. Each
 * arrow goes from a beat to where its throw lands; the orbits are its cycles.
 */
export const Circle: Story = {
  args: { model: draftLadder([5, 3, 1]), shape: 'circle', hands: 1 },
}

/**
 * The circle with a ring for each hand, the right hand's outside, over the
 * span: one round of the hands, which for an odd period is twice the period.
 */
export const CircleWithHands: Story = {
  args: { model: ladder531, shape: 'circle', hands: 2, colorBy: 'prop' },
}

/**
 * Picking beats on the circle, as the pattern editor does when it builds a
 * permutation: the beats are buttons, numbered in the order they are picked.
 */
export const PickOnCircle: Story = {
  args: {
    model: draftLadder([5, 3, 1]),
    shape: 'circle',
    hands: 1,
    selection: [0],
    onPickSite: fn(),
  },
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: /^Beat 3/ }))
    await expect(args.onPickSite).toHaveBeenCalledWith(2)
  },
}

/**
 * Endless: the pattern going on for ever. Throws come in from the left edge
 * and run on past the right one, both fading out, so every beat has its
 * incoming and outgoing throws and the ends are not mistaken for starts and
 * stops. Use it to see a pattern as a steady state rather than a run.
 */
export const Endless: Story = {
  args: { model: ladder741Full, endless: true, colorBy: 'prop' },
}

/**
 * Pointing at a beat's number names the state at that beat, the way the
 * state graph writes it, and lights up the throws in the air then.
 */
export const StateOnHover: Story = {
  args: { model: ladder531, hands: 1 },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await expect(canvas.queryByText(/^state /)).not.toBeInTheDocument()
    const hits = canvasElement.querySelectorAll('rect[fill="transparent"]')
    await userEvent.hover(hits[1])
    await expect(canvas.getByText('state 11001')).toBeVisible()
    await userEvent.unhover(hits[1])
    await expect(canvas.queryByText(/^state /)).not.toBeInTheDocument()
  },
}
