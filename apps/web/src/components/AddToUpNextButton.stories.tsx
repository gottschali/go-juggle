import type { Meta, StoryObj } from '@storybook/react-vite'
import { http, HttpResponse } from 'msw'
import { expect } from 'storybook/test'
import { trick531 } from '../../.storybook/msw-handlers'
import { AddToUpNextButton } from './AddToUpNextButton'

const meta = {
  component: AddToUpNextButton,
  tags: ['ai-generated'],
  args: { trickId: trick531.id, trickName: '531' },
} satisfies Meta<typeof AddToUpNextButton>

export default meta
type Story = StoryObj<typeof meta>

/** On a trick's page: queue it for the next session. */
export const OnATrick: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Practise next' }))
    await expect(await canvas.findByRole('button', { name: 'Up next' })).toBeDisabled()
  },
}

/** An icon only, in a row of suggestions. */
export const Compact: Story = { args: { compact: true } }

/** The queue couldn't be reached: the button turns red and its tooltip says why. */
export const Failing: Story = {
  args: { compact: true },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get('/api/v1/practice-plans/up-next', () =>
        HttpResponse.json({ detail: 'Server unavailable' }, { status: 503 }),
      ),
    )
  },
}
