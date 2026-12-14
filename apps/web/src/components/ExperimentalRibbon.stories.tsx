import { Select } from '@mantine/core'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'
import { BetaMark, ExperimentalRibbon } from './ExperimentalRibbon'

const meta = {
  component: ExperimentalRibbon,
  tags: ['ai-generated'],
  args: {
    children: <Select label="Sort by" data={['Props', 'Period', 'Difficulty']} w={220} />,
  },
} satisfies Meta<typeof ExperimentalRibbon>

export default meta
type Story = StoryObj<typeof meta>

/** A control that isn't stable yet, flagged "Beta" where it is; the ribbon opens the feedback dialog. */
export const Default: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Beta: send feedback' }))
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByRole('dialog', { name: 'Send feedback' })).toBeVisible()
  },
}

/** With its own word, e.g. for a sort that's a heuristic. */
export const CustomLabel: Story = { args: { label: 'Heuristic' } }

/** A whole view in beta (the swipe view): the mark beside its title, which opens the same dialog. */
export const Mark: Story = {
  render: () => <BetaMark />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Beta: send feedback' }))
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByRole('dialog', { name: 'Send feedback' })).toBeVisible()
  },
}
