import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { cascade, communityTrickExamples, guestUser, http } from '../../.storybook/msw-handlers'
import { defaultCommunityFilters } from '../api/tricks'
import { CommunityCatalogPanel } from './CommunityCatalogPanel'

const meta = {
  component: CommunityCatalogPanel,
  tags: ['ai-generated'],
  parameters: { layout: 'fullscreen' },
  args: { filters: defaultCommunityFilters, onChange: fn() },
} satisfies Meta<typeof CommunityCatalogPanel>

export default meta
type Story = StoryObj<typeof meta>

/** A visitor starts a guest session and adds the selected community trick in one action. */
export const AddAsGuest: Story = {
  beforeEach: ({ msw }) => {
    let guest = false
    let added = false
    msw.use(
      http.get('/auth/me', ({ response }) =>
        guest ? response(200).json(guestUser) : response(204).empty(),
      ),
      http.post('/auth/guest', ({ response }) => {
        guest = true
        return response(200).json({ id: guestUser.id, email: '' })
      }),
      http.get('/tricks/community', ({ response }) =>
        response(200).json({
          tricks: [{ ...communityTrickExamples[0], inLibrary: added }, communityTrickExamples[1]],
          total: 2,
        }),
      ),
      http.post('/tricks/{id}/library', ({ params, response }) => {
        expect(guest).toBe(true)
        expect(params.id).toBe(cascade.id)
        added = true
        return response(204).empty()
      }),
    )
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Add Cascade to library' }))
    await expect(await canvas.findByText('In library')).toBeVisible()
    await expect(canvas.getByRole('link', { name: 'Cascade' })).toBeVisible()
  },
}

/** Clearing the filters leaves the rows per page as chosen. */
export const ClearFilters: Story = {
  args: { filters: { ...defaultCommunityFilters, q: 'cascade', pageSize: 100 } },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Clear filters' }))
    const { q, props, difficulty } = defaultCommunityFilters
    await expect(args.onChange).toHaveBeenCalledWith({ q, props, difficulty })
  },
}

/** The picker leaves out archived tricks: a page of nothing else still has the pager. */
export const PageWithNothingToSelect: Story = {
  args: { selection: { onPick: fn() } },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get('/tricks/community', ({ response }) =>
        response(200).json({
          tricks: communityTrickExamples.map((item) => ({
            ...item,
            inLibrary: true,
            archived: true,
          })),
          total: 60,
        }),
      ),
    )
  },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Next page' }))
    await expect(args.onChange).toHaveBeenCalledWith({ page: 2 })
    await expect(canvas.queryByText('Cascade')).not.toBeInTheDocument()
  },
}
