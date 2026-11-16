import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'
import { AdminIcon } from '../icons'
import AppSpotlight from './AppSpotlight'

const meta = {
  component: AppSpotlight,
  tags: ['ai-generated'],
  // Opened, as the navbar's search button or Ctrl+K leaves it.
  args: { openRequests: 1 },
} satisfies Meta<typeof AppSpotlight>

export default meta
type Story = StoryObj<typeof meta>

const searchField = 'Search pages, siteswaps and terms'

/** Opened with nothing typed: every page, by navigation group. */
export const AllPages: Story = {
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByRole('button', { name: /Siteswap Generator/ })).toBeVisible()
  },
}

/** A siteswap typed in: its Siteswap Info page comes first, ready for Enter. */
export const SiteswapTyped: Story = {
  play: async ({ canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.type(await body.findByLabelText(searchField), '531')
    // The siteswap module loads on first use, which can take a while.
    await expect(
      await body.findByText('Siteswap Info: 531', undefined, { timeout: 15_000 }),
    ).toBeVisible()
    await expect(body.getByRole('button', { name: /^Siteswap Info: 531/ })).toHaveAttribute(
      'data-selected',
    )
  },
}

/** A word that is a glossary term: its definition is offered after the pages. */
export const GlossaryTerm: Story = {
  play: async ({ canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.type(await body.findByLabelText(searchField), 'orbit')
    await expect(await body.findByRole('button', { name: /^Orbit/ })).toBeVisible()
  },
}

/** A topic the help covers: its article is offered, by title or by summary. */
export const HelpArticle: Story = {
  play: async ({ canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.type(await body.findByLabelText(searchField), 'goals')
    await expect(await body.findByRole('button', { name: /^Goals/ })).toBeVisible()
  },
}

/** A page outside the navigation, such as the changelog: it is found by name. */
export const StaticPage: Story = {
  play: async ({ canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.type(await body.findByLabelText(searchField), 'changelog')
    await expect(await body.findByRole('button', { name: /^Changelog/ })).toBeVisible()
  },
}

/** For an admin: the Admin page is among the results. */
export const Admin: Story = {
  args: {
    extraPages: [
      {
        id: 'admin',
        label: 'Admin',
        to: '/admin',
        Icon: AdminIcon,
        description: 'Account statistics and administration.',
      },
    ],
  },
  play: async ({ canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.type(await body.findByLabelText(searchField), 'admin')
    await expect(await body.findByRole('button', { name: /^Admin/ })).toBeVisible()
  },
}
