import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { JugglerSheets } from './JugglerSheets'

const meta = {
  component: JugglerSheets,
  tags: ['ai-generated'],
} satisfies Meta<typeof JugglerSheets>

export default meta
type Story = StoryObj<typeof meta>

/** Two jugglers throwing together, as the Prechac tool shows 4p 3: who starts with what, and each throw. */
export const TwoJugglers: Story = {
  args: { pattern: '<4p3|34p>' },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Juggler A', {}, { timeout: 10_000 })).toBeVisible()
    await expect(
      canvas.getByRole('img', { name: 'Starts with 2 in the right hand, 2 in the left' }),
    ).toBeVisible()
    await expect(
      canvas.getByRole('img', { name: 'Starts with 2 in the right hand, 1 in the left' }),
    ).toBeVisible()
  },
}
