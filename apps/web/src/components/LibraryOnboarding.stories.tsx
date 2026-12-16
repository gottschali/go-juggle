import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { cascade, communityTrickExamples, http } from '../../.storybook/msw-handlers'
import { trickHref } from '../lib/routes'
import { LibraryOnboarding } from './LibraryOnboarding'

const meta = {
  component: LibraryOnboarding,
  tags: ['ai-generated'],
  parameters: { layout: 'fullscreen' },
  args: { onImport: fn(), onBrowse: fn() },
} satisfies Meta<typeof LibraryOnboarding>

export default meta
type Story = StoryObj<typeof meta>

/** A new juggler can open a shared trick directly from the empty library. */
export const Empty: Story = {
  beforeEach: ({ msw }) => {
    msw.use(
      http.get('/tricks/community', ({ request, response }) => {
        expect(new URL(request.url).searchParams.get('shared.limit')).toBe('4')
        return response(200).json({ tricks: communityTrickExamples, hasMore: true })
      }),
    )
  },
  play: async ({ canvas, userEvent, args }) => {
    await expect(await canvas.findByRole('button', { name: 'Start with the basics' })).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Import your records' }))
    await expect(args.onImport).toHaveBeenCalled()
    await userEvent.click(canvas.getByRole('button', { name: 'Browse Community' }))
    await expect(args.onBrowse).toHaveBeenCalled()
    await expect(await canvas.findByRole('link', { name: 'Cascade' })).toHaveAttribute(
      'href',
      trickHref(cascade.id),
    )
  },
}
