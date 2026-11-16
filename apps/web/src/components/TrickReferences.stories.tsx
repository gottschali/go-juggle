import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'
import { http, trick531 } from '../../.storybook/msw-handlers'
import { SamePatternTricks } from './TrickReferences'

// The user keeps 531 twice: as an unnamed trick and as "Shower-ish".
const named531 = { ...trick531, id: '01960000-0000-7000-8000-000000000199', name: 'Shower-ish' }

const meta = {
  component: SamePatternTricks,
  tags: ['ai-generated'],
  args: { trick: trick531 },
  beforeEach({ msw }) {
    msw.use(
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
} satisfies Meta<typeof SamePatternTricks>

export default meta
type Story = StoryObj<typeof meta>

/**
 * On the page of a trick the user keeps under another name too: the other
 * is linked, and the merge button opens the merge dialog with both.
 */
export const MergeFromSamePattern: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await expect(await canvas.findByRole('link', { name: 'Shower-ish' })).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Merge the tricks of this pattern' }))
    const dialog = within(canvasElement.ownerDocument.body)
    await expect(await dialog.findByRole('dialog', { name: 'Merge 2 tricks' })).toBeVisible()
  },
}

/** A trick the user can read but does not own: the link, and no merging. */
export const NotOwned: Story = {
  args: { trick: { ...trick531, owned: false } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('link', { name: 'Shower-ish' })).toBeVisible()
    await expect(canvas.queryByRole('button', { name: /Merge/ })).toBeNull()
  },
}
