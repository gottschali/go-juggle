import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { enumerateCards } from '../lib/jugglingCards'
import { JugglingCardsDiagram } from './JugglingCardDiagram'

const throwCards = enumerateCards(3, 1).filter((card) => card.isThrow)
/** Three throw cards of three balls, one after another: a closed sequence, so a pattern. */
const threeBalls = [throwCards[2], throwCards[0], throwCards[1]]

const multiplexCards = enumerateCards(3, 2)
const out = multiplexCards.find(
  (card) => card.isThrow && card.arrival.join() !== card.departure.join(),
)!
const back = multiplexCards.find(
  (card) =>
    card.isThrow &&
    card.arrival.join() === out.departure.join() &&
    card.departure.join() === out.arrival.join(),
)!
/** Two cards that go to another state and back, which with a multiplex has groups of two balls. */
const multiplex = [out, back]

const meta = {
  component: JugglingCardsDiagram,
  tags: ['ai-generated'],
  args: { cards: threeBalls, cyclic: true, numbered: true },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 560 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof JugglingCardsDiagram>

export default meta
type Story = StoryObj<typeof meta>

/**
 * A closed sequence of cards in the ladder's style: each state a column of
 * groups, each card the lines to the next one, and a throw card dropping its
 * lowest group to the hand's level and throwing it up again. A path that runs
 * off the right edge is the one that comes in on the left. Use it for a
 * sequence being built or the cards of a pattern.
 */
export const Sequence: Story = {}

/**
 * Pointing at a line, a group or a card lights up the whole path of that ball
 * and fades the rest, as the ladder does for an orbit.
 */
export const HoverLightsPath: Story = {
  args: { onHoverCard: fn() },
  play: async ({ canvasElement, args, userEvent }) => {
    const lines = () =>
      [...canvasElement.querySelectorAll<SVGGElement>('g[opacity]')].filter((g) =>
        g.querySelector('path'),
      )
    await expect(lines().every((g) => g.getAttribute('opacity') === '1')).toBe(true)
    await userEvent.hover(canvasElement.querySelector('[data-testid="card-1"]')!)
    await expect(args.onHoverCard).toHaveBeenCalledWith(1)
    const dimmed = lines().filter((g) => g.getAttribute('opacity') !== '1')
    await expect(dimmed.length).toBeGreaterThan(0)
    await expect(dimmed.length).toBeLessThan(lines().length)
  },
}

/**
 * A card from another group's side, lit as if the pointer were on it: how a
 * list of the cards points at one in the picture.
 */
export const HighlightedFromOutside: Story = {
  args: { highlightCard: 0 },
  play: async ({ canvasElement }) => {
    const dimmed = [...canvasElement.querySelectorAll<SVGGElement>('g[opacity="0.18"]')]
    await expect(dimmed.length).toBeGreaterThan(0)
  },
}

/**
 * With `onMove` each card has a handle under it: drag it sideways, or focus it
 * and press an arrow key, to put the card in another place. Use it where the
 * sequence is being built and its order is the user's to change.
 */
export const Reorderable: Story = {
  args: { onMove: fn() },
  play: async ({ canvas, args, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Move card 1' }))
    await userEvent.keyboard('{ArrowRight}')
    await expect(args.onMove).toHaveBeenCalledWith(0, 1)
  },
}

/** One card, as in the palette: it fills the width it is given and has no numbers. */
export const SingleCard: Story = {
  args: { cards: [throwCards[1]], cyclic: false, numbered: false },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 140 }}>
        <Story />
      </div>
    ),
  ],
}

/** With a multiplex a group can hold several props; its size is written in it. */
export const Multiplex: Story = {
  args: { cards: multiplex },
}

/**
 * Many cards do not shrink below a size they can be read at: the strip
 * scrolls inside its own box, never the page.
 */
export const Long: Story = {
  args: { cards: Array.from({ length: 12 }, (_, i) => threeBalls[i % 3]) },
  decorators: [
    (Story) => (
      <div style={{ maxWidth: 343 }}>
        <Story />
      </div>
    ),
  ],
}
