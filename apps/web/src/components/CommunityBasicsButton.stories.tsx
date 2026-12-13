import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, waitFor } from 'storybook/test'
import { guestUser, http } from '../../.storybook/msw-handlers'
import { CommunityBasicsButton } from './CommunityBasicsButton'

const meta = {
  component: CommunityBasicsButton,
  tags: ['ai-generated'],
} satisfies Meta<typeof CommunityBasicsButton>

export default meta
type Story = StoryObj<typeof meta>
const add = fn()

/** Starting with the basics creates a guest session and adds the starter tricks together. */
export const StartWithoutAccount: Story = {
  beforeEach: ({ msw }) => {
    let guest = false
    add.mockClear()
    msw.use(
      http.get('/auth/me', ({ response }) =>
        guest ? response(200).json(guestUser) : response(204).empty(),
      ),
      http.post('/auth/guest', ({ response }) => {
        guest = true
        return response(200).json({ id: guestUser.id, email: '' })
      }),
      http.post('/tricks/community/basics', ({ response }) => {
        expect(guest).toBe(true)
        add()
        return response(204).empty()
      }),
    )
  },
  play: async ({ canvas, userEvent }) => {
    const start = () => canvas.getByRole('button', { name: 'Start with the basics' })
    await waitFor(() => expect(start()).toBeEnabled())
    await userEvent.click(start())
    await waitFor(() => expect(add).toHaveBeenCalledTimes(1))
  },
}
