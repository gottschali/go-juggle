import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, waitFor, within } from 'storybook/test'
import { communityBox, communityTrickExamples, http } from '../../.storybook/msw-handlers'
import { CommunityMergeModal } from './CommunityMergeModal'

const source = communityTrickExamples[0].trick
const meta = {
  component: CommunityMergeModal,
  tags: ['ai-generated'],
  parameters: { layout: 'fullscreen' },
  args: { trick: source, onClose: fn() },
} satisfies Meta<typeof CommunityMergeModal>

export default meta
type Story = StoryObj<typeof meta>

/** A moderator selects a surviving community entry and confirms the merge. */
export const ConfirmingAMerge: Story = {
  beforeEach: ({ msw }) => {
    msw.use(
      http.post('/tricks/{id}/community-merge', async ({ params, request, response }) => {
        expect(params.id).toBe(source.id)
        expect(await request.json()).toEqual({ targetId: communityBox.id })
        return response(200).json(communityBox)
      }),
    )
  },
  play: async ({ canvasElement, userEvent, args }) => {
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'))
    await expect(dialog.queryByRole('button', { name: 'Merge tricks' })).toBeNull()
    await userEvent.click(await dialog.findByRole('button', { name: 'Select Box' }))
    await expect(dialog.getByText(/old links to Cascade open the surviving trick/)).toBeVisible()
    await userEvent.click(dialog.getByRole('button', { name: 'Merge tricks' }))
    await waitFor(() => expect(args.onClose).toHaveBeenCalled())
  },
}
