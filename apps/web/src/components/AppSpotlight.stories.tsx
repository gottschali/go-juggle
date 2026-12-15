import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, waitFor, within } from 'storybook/test'
import { signedIn } from '../../.storybook/msw-handlers'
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

/** The label of the group an action is in, which Mantine draws from a CSS variable. */
const groupOf = (action: Element | null) =>
  action
    ?.closest<HTMLElement>('.mantine-Spotlight-actionsGroup')
    ?.style.getPropertyValue('--spotlight-label')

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

/**
 * Signed in, the name of one of the user's tricks: it is offered under
 * Tricks, ready for Enter. The followed list appears under Lists.
 */
export const YourTrick: Story = {
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
  },
  play: async ({ canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.type(await body.findByLabelText(searchField), 'mills')
    const trick = await body.findByRole('button', { name: /^Mills' Mess/ })
    await expect(trick).toBeVisible()
    await expect(groupOf(trick)).toBe("'Tricks'")
    const followed = (await body.findByText(/Mess family$/)).closest('[data-action]')
    await expect(followed).toBeVisible()
    await expect(groupOf(followed)).toBe("'Lists'")
  },
}

/**
 * Signed in, words from one of the user's lists: it is offered under Lists,
 * reached with the arrow keys and opened with Enter.
 */
export const YourList: Story = {
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
  },
  play: async ({ canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.type(await body.findByLabelText(searchField), 'basics')
    // The highlighted word is a mark of its own, so the label is found by its text.
    const list = (await body.findByText(/^Three-ball/)).closest('[data-action]')
    await expect(groupOf(list)).toBe("'Lists'")
    const actions = [...body.getAllByRole('button')].filter((b) => b.hasAttribute('data-action'))
    const at = actions.indexOf(list as HTMLElement)
    await expect(at).toBeGreaterThanOrEqual(0)
    for (let i = 0; i < at; i += 1) await userEvent.keyboard('{ArrowDown}')
    await expect(list).toHaveAttribute('data-selected')
    // Enter opens it, which closes the search.
    await userEvent.keyboard('{Enter}')
    await waitFor(() => expect(list).not.toBeInTheDocument())
  },
}

/** Signed out, the same words find none of the lists: they are not searched. */
export const SignedOutNoLibrary: Story = {
  play: async ({ canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.type(await body.findByLabelText(searchField), 'basics')
    await expect(await body.findByText('Nothing found')).toBeVisible()
    await expect(body.queryByText(/^Three-ball/)).toBeNull()
  },
}
