import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, waitFor, within } from 'storybook/test'
import { customGoal, http, statGoal } from '../../.storybook/msw-handlers'
import { EditGoalModal } from './EditGoalModal'

const meta = {
  component: EditGoalModal,
  tags: ['ai-generated'],
  args: { opened: true, onClose: fn(), goal: statGoal },
} satisfies Meta<typeof EditGoalModal>

export default meta
type Story = StoryObj<typeof meta>

/** Raising a stat goal's target, or turning it into a milestone with the switch. */
export const StatGoal: Story = {
  play: async ({ canvasElement, userEvent, args, msw }) => {
    let sent: unknown
    msw.use(
      http.patch('/goals/{id}', async ({ request, response }) => {
        sent = await request.json()
        return response(200).json({ ...statGoal, milestone: true })
      }),
    )
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'))
    await userEvent.click(dialog.getByRole('switch', { name: /Milestone/ }))
    await userEvent.click(dialog.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(args.onClose).toHaveBeenCalled())
    await expect(sent).toMatchObject({ stat: 'best', target: 100, milestone: true })
  },
}

/** A custom goal: its text instead of a target. */
export const CustomGoal: Story = { args: { goal: customGoal } }

/** Six open milestones are one too many: the server's refusal shows in the modal. */
export const TooManyMilestones: Story = {
  play: async ({ canvasElement, userEvent, msw }) => {
    msw.use(
      http.patch('/goals/{id}', ({ response }) =>
        response('default').json(
          {
            type: 'about:blank',
            status: 409,
            detail:
              "you already have 5 milestones you haven't achieved; achieve one, or make it a plain goal again, first",
          },
          { status: 409 },
        ),
      ),
    )
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'))
    await userEvent.click(dialog.getByRole('switch', { name: /Milestone/ }))
    await userEvent.click(dialog.getByRole('button', { name: 'Save' }))
    await expect(await dialog.findByText(/already have 5 milestones/)).toBeVisible()
  },
}
