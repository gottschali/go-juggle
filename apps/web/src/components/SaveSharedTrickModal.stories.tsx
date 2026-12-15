import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, waitFor, within } from 'storybook/test'
import {
  guestUser,
  http,
  sharedTrick,
  sharedTrickList,
  sharedTrickMatch,
  signedIn,
} from '../../.storybook/msw-handlers'
import { SaveSharedTrickModal } from './SaveSharedTrickModal'

const meta = {
  component: SaveSharedTrickModal,
  tags: ['ai-generated'],
  parameters: { layout: 'fullscreen' },
  args: { trick: sharedTrick, listId: sharedTrickList.id, onClose: fn() },
} satisfies Meta<typeof SaveSharedTrickModal>

export default meta
type Story = StoryObj<typeof meta>

/** A visitor can preview a match and save it as their first guest action. */
export const CommunityMatch: Story = {
  beforeEach: ({ msw }) => {
    let guest = false
    msw.use(
      http.get('/auth/me', ({ response }) =>
        guest ? response(200).json(guestUser) : response(204).empty(),
      ),
      http.post('/auth/guest', ({ response }) => {
        guest = true
        return response(200).json({ id: guestUser.id, email: '' })
      }),
      http.get('/tricks/{id}/community-matches', ({ request, response }) => {
        expect(new URL(request.url).searchParams.get('listId')).toBe(sharedTrickList.id)
        return response(200).json([sharedTrickMatch])
      }),
      http.post('/tricks/{id}/library', ({ params, response }) => {
        expect(guest).toBe(true)
        expect(params.id).toBe(sharedTrickMatch.id)
        return response(204).empty()
      }),
    )
  },
  play: async ({ canvasElement, userEvent, args }) => {
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'))
    const save = await dialog.findByRole('button', { name: 'Add to library: Cascade' })
    await expect(
      dialog.queryByRole('button', { name: 'Copy to my library' }),
    ).not.toBeInTheDocument()
    await userEvent.click(save)
    await waitFor(() => expect(args.onClose).toHaveBeenCalled())
  },
}

/** A reader can copy the trick when it has no equivalent in the catalog. */
export const PrivateCopy: Story = {
  beforeEach: ({ msw }) => {
    msw.use(
      signedIn,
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
    const copy = await dialog.findByRole('button', { name: 'Copy to my library' })
    await waitFor(() => expect(copy).toBeEnabled())
    await userEvent.click(copy)
    await waitFor(() => expect(args.onClose).toHaveBeenCalled())
  },
}

/** A reader with several possible matches chooses the catalog entry to save. */
export const SeveralMatches: Story = {
  beforeEach: ({ msw }) => {
    msw.use(
      http.get('/tricks/{id}/community-matches', ({ response }) =>
        response(200).json([
          sharedTrickMatch,
          { ...sharedTrickMatch, id: sharedTrick.id, name: 'Cascade variation' },
        ]),
      ),
    )
  },
  play: async ({ canvasElement }) => {
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'))
    await expect(
      await dialog.findByRole('button', { name: 'Add to library: Cascade variation' }),
    ).toBeVisible()
    await expect(dialog.getByRole('button', { name: /^Add to library: Cascade$/ })).toBeVisible()
  },
}
