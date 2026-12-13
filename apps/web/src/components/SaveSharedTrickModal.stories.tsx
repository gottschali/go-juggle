import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, waitFor, within } from 'storybook/test'
import { http, sharedTrick, sharedTrickList, sharedTrickMatch } from '../../.storybook/msw-handlers'
import { SaveSharedTrickModal } from './SaveSharedTrickModal'

const meta = {
  component: SaveSharedTrickModal,
  tags: ['ai-generated'],
  parameters: { layout: 'fullscreen' },
  args: { trick: sharedTrick, listId: sharedTrickList.id, onClose: fn() },
} satisfies Meta<typeof SaveSharedTrickModal>

export default meta
type Story = StoryObj<typeof meta>

/** A reader can add the matching community entry before choosing to copy the trick. */
export const CommunityMatch: Story = {
  beforeEach: ({ msw }) => {
    msw.use(
      http.get('/tricks/{id}/community-matches', ({ request, response }) => {
        expect(new URL(request.url).searchParams.get('listId')).toBe(sharedTrickList.id)
        return response(200).json([sharedTrickMatch])
      }),
      http.post('/tricks/{id}/library', ({ params, response }) => {
        expect(params.id).toBe(sharedTrickMatch.id)
        return response(204).empty()
      }),
    )
  },
  play: async ({ canvasElement, userEvent, args }) => {
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'))
    await userEvent.click(await dialog.findByRole('button', { name: 'Add Cascade' }))
    await waitFor(() => expect(args.onClose).toHaveBeenCalled())
  },
}

/** A reader can copy the trick when it has no equivalent in the catalog. */
export const PrivateCopy: Story = {
  beforeEach: ({ msw }) => {
    msw.use(
      http.get('/tricks/{id}/community-matches', ({ response }) => response(200).json([])),
      http.post('/tricks/{id}/copy', async ({ request, response }) => {
        expect(new URL(request.url).searchParams.get('listId')).toBe(sharedTrickList.id)
        const { id } = await request.json()
        return response(201).json({ ...sharedTrick, id, owned: true })
      }),
    )
  },
  play: async ({ canvasElement, userEvent, args }) => {
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'))
    const copy = await dialog.findByRole('button', { name: 'Make my own copy' })
    await waitFor(() => expect(copy).toBeEnabled())
    await userEvent.click(copy)
    await waitFor(() => expect(args.onClose).toHaveBeenCalled())
  },
}
