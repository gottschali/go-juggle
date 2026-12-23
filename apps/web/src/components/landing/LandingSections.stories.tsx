import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import {
  ElsewhereSection,
  ExperimentalSection,
  PillarsSection,
  TrainingSection,
} from './LandingSections'

const meta = {
  component: PillarsSection,
  tags: ['ai-generated'],
} satisfies Meta<typeof PillarsSection>

export default meta
type Story = StoryObj<typeof meta>

/** The three things Go Juggle is made of, each feature a link to its app or docs. */
export const Pillars: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: 'Generator' })).toHaveAttribute(
      'href',
      '/apps/generator',
    )
  },
}

/** The tools still in the lab: the smartwatch leads to its concept page. */
export const Experimental: Story = {
  render: () => <ExperimentalSection />,
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('link', { name: 'Smartwatch integration (concept)' }),
    ).toHaveAttribute('href', '/watch')
  },
}

/** A titled list of features, some with two icons. */
export const Training: Story = { render: () => <TrainingSection /> }

/** What Go Juggle leaves to other sites, with what is planned behind a toggle. */
export const WhatItIsNot: Story = {
  render: () => <ElsewhereSection />,
  play: async ({ canvas, userEvent }) => {
    const [planned] = canvas.getAllByRole('button', { name: "What's planned" })
    await userEvent.click(planned)
    await expect(planned).toHaveAttribute('aria-expanded', 'true')
    await expect(await canvas.findByText(/Following friends/)).toBeVisible()
  },
}
