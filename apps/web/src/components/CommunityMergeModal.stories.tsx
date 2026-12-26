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
      http.get('/tricks/{id}/community-merge', ({ params, request, response }) => {
        expect(params.id).toBe(source.id)
        expect(new URL(request.url).searchParams.get('targetId')).toBe(communityBox.id)
        return response(200).json({
          source: { ...source, description: 'Earlier teaching notes.' },
          target: communityBox,
          links: 2,
          references: 1,
          listEntries: 4,
          combinedListEntries: 1,
          practiceRecords: 12,
        })
      }),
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
    await userEvent.click(await dialog.findByRole('button', { name: 'Select: Box' }))
    await expect(await dialog.findByText('The source description will be dropped.')).toBeVisible()
    await expect(dialog.getByText('Practice records')).toBeVisible()
    await expect(dialog.getByText('12')).toBeVisible()
    await expect(dialog.getByText(/1 list already contains both tricks/)).toBeVisible()
    await userEvent.click(dialog.getByRole('button', { name: 'Merge tricks' }))
    await waitFor(() => expect(args.onClose).toHaveBeenCalled())
  },
}
