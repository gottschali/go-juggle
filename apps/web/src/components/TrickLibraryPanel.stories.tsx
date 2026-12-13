import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, waitFor } from 'storybook/test'
import { cascade, communityTrickExamples, http, signedInGuest } from '../../.storybook/msw-handlers'
import TrickLibraryPanel from './TrickLibraryPanel'

const meta = {
  component: TrickLibraryPanel,
  tags: ['ai-generated'],
  parameters: { layout: 'fullscreen', route: '/apps/tricks' },
} satisfies Meta<typeof TrickLibraryPanel>

export default meta
type Story = StoryObj<typeof meta>

/** A guest can fill their empty library with shared starters and open one to practice. */
export const GuestLibrary: Story = {
  beforeEach: ({ msw }) => {
    let added = false
    msw.use(
      signedInGuest,
      http.get('/tricks', ({ response }) =>
        response(200).json(added ? [{ ...cascade, community: true, owned: false }] : []),
      ),
      http.get('/tricks/community', ({ response }) =>
        response(200).json({ tricks: communityTrickExamples, hasMore: true }),
      ),
      http.post('/tricks/community/basics', ({ response }) => {
        added = true
        return response(204).empty()
      }),
    )
  },
  play: async ({ canvas, userEvent }) => {
    await expect(
      await canvas.findByRole('heading', { name: 'Try a community trick' }),
    ).toBeVisible()
    await userEvent.click(await canvas.findByRole('button', { name: 'Start with the basics' }))
    await waitFor(() =>
      expect(canvas.queryByRole('heading', { name: 'Try a community trick' })).toBeNull(),
    )
    await expect(await canvas.findByRole('link', { name: 'Cascade' })).toHaveAttribute(
      'href',
      `/apps/tricks/${cascade.id}`,
    )
    await expect(canvas.queryByText('Your library is empty')).toBeNull()
  },
}
