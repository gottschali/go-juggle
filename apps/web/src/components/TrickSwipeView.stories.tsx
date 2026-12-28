import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { expect, fireEvent, fn, spyOn, waitFor, within } from 'storybook/test'
import {
  communityBox,
  http,
  listEntries,
  sharedListEntries,
  sharedTrickList,
  signedIn,
} from '../../.storybook/msw-handlers'
import { trickHref } from '../lib/routes'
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
  args: { listId: sharedTrickList.id },
  beforeEach: ({ msw }) => {
    msw.use(
      signedIn,
      http.post('/tricks/{id}/copy', async ({ request, response }) => {
        const { id } = await request.json()
        expect(new URL(request.url).searchParams.get('listId')).toBe(sharedTrickList.id)
        return response(201).json({ ...sharedListEntries[0].trick!, id, owned: true })
      }),
    )
  },
  play: async ({ canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body)
    await expect(await page.findByText('1 of 3')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Shower' })).toHaveAttribute(
      'href',
      trickHref(sharedListEntries[0].trick!.id, sharedTrickList.id),
    )
    await userEvent.click(page.getByRole('button', { name: 'Copy Shower to my library' }))
    await expect(await page.findByText('2 of 3')).toBeVisible()
    await waitFor(() => expect(page.getByRole('status')).toHaveTextContent('Copied Shower'))
  },
}

/** A page keeps the card in its address, so coming back from a trick returns to it. */
export const OnAGivenCard: Story = {
  args: { card: sharedListEntries[1].trick!.id, onCardChange: fn() },
  play: async ({ args, canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body)
    await expect(await page.findByText('2 of 3')).toBeVisible()
    await userEvent.click(page.getByRole('button', { name: 'Next trick' }))
    await waitFor(() =>
      expect(args.onCardChange).toHaveBeenCalledWith(sharedListEntries[2].trick!.id),
    )
  },
}

/** Closed while a card still flies off: the page is not told of another card, which would open the view again. */
export const ClosedWhileSwiping: Story = {
  args: { onCardChange: fn(), onClose: fn() },
  beforeEach: () => {
    // the tests ask for reduced motion, in which no card flies
    const { matchMedia } = window
    spyOn(window, 'matchMedia').mockImplementation((query) =>
      matchMedia.call(window, query.includes('reduced-motion') ? 'not all' : query),
    )
  },
  render: function Render(args) {
    const [open, setOpen] = useState(true)
    return open ? (
      <TrickSwipeView
        {...args}
        onClose={() => {
          setOpen(false)
          args.onClose()
        }}
      />
    ) : (
      <></>
    )
  },
  play: async ({ args, canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)
    const next = await page.findByRole('button', { name: 'Next trick' })
    // at once: userEvent can take longer than the card does to leave
    void fireEvent.click(next)
    void fireEvent.keyDown(next, { key: 'Escape' })
    await expect(args.onClose).toHaveBeenCalled()
    await new Promise((done) => setTimeout(done, 400))
    await expect(args.onCardChange).not.toHaveBeenCalled()
  },
}

/** Saving a catalog trick from a list opens the same community entry. */
export const SavingACommunityTrick: Story = {
  args: { entries: [{ ...sharedListEntries[0], trick: communityBox }] },
  beforeEach: ({ msw }) => {
    msw.use(
      signedIn,
      http.post('/tricks/{id}/library', ({ params, response }) => {
        expect(params.id).toBe(communityBox.id)
        return response(204).empty()
      }),
    )
  },
  play: async ({ canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body)
    await userEvent.click(await page.findByRole('button', { name: 'Add Box to library' }))
    const saved = within(page.getByRole('status'))
    await expect(await saved.findByRole('link', { name: 'Open' })).toHaveAttribute(
      'href',
      trickHref(communityBox.id),
    )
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
    await expect(page.getByRole('button', { name: 'Copy 531 to my library' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(await page.findByRole('button', { name: /^Saved/ })).toBeVisible()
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
