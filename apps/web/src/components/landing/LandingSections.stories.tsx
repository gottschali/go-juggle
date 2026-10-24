import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { ElsewhereSection, LearnSection } from './LandingSections'

const meta = {
  component: LearnSection,
  tags: ['ai-generated'],
} satisfies Meta<typeof LearnSection>

export default meta
type Story = StoryObj<typeof meta>

/** On the signed-in home page: the section's links, without a preview. */
export const WithoutPreview: Story = {}

/** On the landing page: the links with the tools' preview beside them. */
export const WithPreview: Story = { args: { withPreview: true } }

/** What Go Juggle leaves to other sites, with what is planned behind a toggle. */
export const WhatItIsNot: Story = {
  render: () => <ElsewhereSection />,
  play: async ({ canvas, userEvent }) => {
    const [planned] = canvas.getAllByRole('button', { name: "What's planned" })
    await userEvent.click(planned)
    await expect(planned).toHaveAttribute('aria-expanded', 'true')
    await expect(await canvas.findByText(/following friends/)).toBeVisible()
  },
}
