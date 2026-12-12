import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, waitFor, within } from 'storybook/test'
import { http, trick441 } from '../../.storybook/msw-handlers'
import { UnpublishTrickModal } from './UnpublishTrickModal'

const meta = {
  component: UnpublishTrickModal,
  tags: ['ai-generated'],
  parameters: { layout: 'fullscreen' },
  args: {
    trick: { ...trick441, name: 'Shower', owned: false, community: true, viewerIsPublisher: true },
    onClose: fn(),
  },
} satisfies Meta<typeof UnpublishTrickModal>

export default meta
type Story = StoryObj<typeof meta>

const dialogOf = async (canvasElement: HTMLElement) =>
  within(
    await within(canvasElement.ownerDocument.body).findByRole('dialog', {
      name: 'Unpublish “Shower”?',
    }),
  )

/** Explains what will happen to ownership, shared lists, and the publication limit. */
export const BeforeUnpublishing: Story = {
  play: async ({ canvasElement }) => {
    const dialog = await dialogOf(canvasElement)
    await expect(
      dialog.getByText(/publishing it again uses another publication slot/i),
    ).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Unpublish' })).toBeEnabled()
  },
}

/** A publisher can reclaim their trick when it is still unused by other accounts. */
export const Unpublished: Story = {
  beforeEach: ({ msw }) => {
    msw.use(
      http.delete('/tricks/{id}/publication', ({ response }) =>
        response(200).json({ ...trick441, name: 'Shower', owned: true }),
      ),
    )
  },
  play: async ({ args, canvasElement, userEvent }) => {
    const dialog = await dialogOf(canvasElement)
    await userEvent.click(dialog.getByRole('button', { name: 'Unpublish' }))
    await waitFor(() => expect(args.onClose).toHaveBeenCalled())
  },
}

/** A publisher sees why a trick that someone else saved stays in the catalog. */
export const UsedByAnotherLibrary: Story = {
  beforeEach: ({ msw }) => {
    msw.use(
      http.delete('/tricks/{id}/publication', ({ response }) =>
        response(409).json({
          type: 'about:blank',
          detail: 'Someone else has this trick in their library.',
        }),
      ),
    )
  },
  play: async ({ args, canvasElement, userEvent }) => {
    const dialog = await dialogOf(canvasElement)
    await userEvent.click(dialog.getByRole('button', { name: 'Unpublish' }))
    await expect(
      await dialog.findByText('Someone else has this trick in their library.'),
    ).toBeVisible()
    await expect(args.onClose).not.toHaveBeenCalled()
  },
}
