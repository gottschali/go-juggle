import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import LexiconPanel from './LexiconPanel'

const meta = {
  component: LexiconPanel,
  tags: ['ai-generated'],
} satisfies Meta<typeof LexiconPanel>

export default meta
type Story = StoryObj<typeof meta>

/** Every glossary term on a card, alphabetically. */
export const Default: Story = {}

/** A search narrows the cards to the terms whose title or aliases contain it. */
export const Searched: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Search terms' }), 'orbit')
    await expect(canvas.getByRole('link', { name: 'Orbit' })).toBeVisible()
    await expect(canvas.getByRole('link', { name: 'Monorb' })).toBeVisible()
    await expect(canvas.queryByRole('link', { name: 'Prime' })).toBeNull()
  },
}

/** A search nothing matches says so. */
export const NoMatch: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: 'Search terms' }), 'zzz')
    await expect(canvas.getByText(/No term matches/)).toBeVisible()
  },
}
