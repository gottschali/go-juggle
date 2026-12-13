import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, waitFor, within } from 'storybook/test'
import { listEntries, sharedListEntries, signedIn } from '../../.storybook/msw-handlers'
import { TrickSwipeView } from './TrickSwipeView'

const meta = {
  component: TrickSwipeView,
  tags: ['ai-generated'],
  args: { title: 'Three-ball basics', entries: sharedListEntries, onClose: fn() },
  globals: { viewport: { value: 'mobile1', isRotated: false } },
} satisfies Meta<typeof TrickSwipeView>

export default meta
type Story = StoryObj<typeof meta>

/**
 * Someone else's list (a built-in or public one), signed in: the heart
 * copies the trick into the user's library and moves on to the next card,
 * saying what was saved.
 */
export const SavingASharedTrick: Story = {
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
  },
  play: async ({ canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body)
    await expect(await page.findByText('1 of 3')).toBeVisible()
    await userEvent.click(page.getByRole('button', { name: 'Save Shower to your library' }))
    await expect(await page.findByText('2 of 3')).toBeVisible()
    await waitFor(() => expect(page.getByRole('status')).toHaveTextContent('Saved Shower'))
  },
}

/**
 * The user's own list: every trick is in their library already, so the
 * heart is filled, and the Lists menu files it on their other lists. The
 * note opening the list is left out; a trick's own note shows on its card.
 */
export const OwnList: Story = {
  args: { entries: listEntries },
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
  },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)
    await expect(await page.findByText('1 of 4')).toBeVisible()
    await expect(page.getByText('Keep the 5 at eye height.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Save 531 to your library' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(await page.findByRole('button', { name: /^Lists/ })).toBeVisible()
  },
}

/** Signed out: the heart starts a guest account first, then saves the trick to it. */
export const SignedOut: Story = {}

/** Past the last card: the way round again, or back to the list. */
export const EndOfTheList: Story = {
  args: { entries: sharedListEntries.slice(0, 1) },
  play: async ({ canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body)
    await userEvent.click(await page.findByRole('button', { name: 'Next trick' }))
    await expect(await page.findByText("That's all 1 trick.")).toBeVisible()
    await userEvent.click(page.getByRole('button', { name: 'Start over' }))
    await expect(await page.findByText('1 of 1')).toBeVisible()
  },
}
