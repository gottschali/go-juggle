import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'
import { http, trick531 } from '../../.storybook/msw-handlers'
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

/**
 * The queue couldn't be reached: a notification says what did not happen
 * and why, as for every mutation that doesn't report its own failure.
 */
export const Failing: Story = {
  beforeEach: ({ msw }) => {
    msw.use(
      http.get('/practice-plans/up-next', ({ response }) =>
        response('default').json(
          { type: 'about:blank', detail: 'Server unavailable' },
          { status: 503 },
        ),
      ),
    )
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Practise next' }))
    const body = within(canvasElement.ownerDocument.body)
    const toast = await body.findByRole('alert')
    await expect(toast).toHaveTextContent('Could not put 531 on Up next')
    await expect(toast).toHaveTextContent('Server unavailable')
  },
}
