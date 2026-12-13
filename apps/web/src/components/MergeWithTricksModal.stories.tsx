import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, waitFor, within } from 'storybook/test'
import { http, trick531, signedIn } from '../../.storybook/msw-handlers'
import { MergeWithTricksModal } from './MergeWithTricksModal'

// The user keeps 531 twice: as an unnamed trick and as "Shower-ish".
const named531 = { ...trick531, id: '01960000-0000-7000-8000-000000000199', name: 'Shower-ish' }

const meta = {
  component: MergeWithTricksModal,
  tags: ['ai-generated'],
  args: { trick: trick531, onClose: fn() },
  beforeEach({ msw }) {
    msw.use(
      http.get('/tricks', ({ response }) => response(200).json([trick531, named531])),
      http.get('/tricks/{id}/pattern', ({ response }) =>
        response(200).json({
          pattern: '531',
          stats: [],
          trickCount: 2,
          tricks: [trick531, named531],
        }),
      ),
    )
  },
} satisfies Meta<typeof MergeWithTricksModal>

export default meta
type Story = StoryObj<typeof meta>

/**
 * From a trick's menu: the tricks of the same pattern are already picked,
 * so merging a duplicate is Next and then Merge. Any other of the user's
 * tricks can be added to the pick.
 */
export const SamePatternPreselected: Story = {
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
  },
  play: async ({ canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body)
    const dialog = await body.findByRole('dialog', { name: 'Merge 531 with' })
    await expect(await within(dialog).findByText('Shower-ish (531)')).toBeVisible()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Next' }))
    await waitFor(async () =>
      expect(await body.findByRole('dialog', { name: 'Merge 2 tricks' })).toBeVisible(),
    )
  },
}
