import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'
import { KofiButton, KofiEmbed } from './KofiEmbed'

const meta = {
  component: KofiEmbed,
  tags: ['ai-generated'],
} satisfies Meta<typeof KofiEmbed>

export default meta
type Story = StoryObj<typeof meta>

/**
 * Before the visitor opts in: nothing comes from Ko-fi until the button is
 * pressed, and the link opens the Ko-fi page directly.
 */
export const BeforeLoading: Story = {}

/**
 * In the sidebar footer or settings: a coffee-icon trigger opens the opt-in
 * donation modal without leaving the current page.
 */
export const ModalTrigger: Story = {
  render: () => <KofiButton />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Buy me a coffee' }))
    const body = within(canvasElement.ownerDocument.body)
    const dialog = await body.findByRole('dialog', { name: 'Support Go Juggle' })
    await expect(dialog).toBeVisible()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Load Ko-fi' }))
    await expect(within(dialog).getByTitle('Support Go Juggle')).toBeVisible()
  },
}
