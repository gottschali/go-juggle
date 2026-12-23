import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, within } from 'storybook/test'
import { http, signedIn, statGoal } from '../../.storybook/msw-handlers'
import { GoalShareModal } from './GoalShareModal'

const progress = http.get('/goals/{id}/achievement', ({ response }) =>
  response(200).json({
    sourceId: statGoal.id,
    content: {
      kind: 'progress',
      trick: '531',
      metric: 'catches',
      stat: 'best',
      target: 100,
      value: 42,
    },
  }),
)

const meta = {
  component: GoalShareModal,
  tags: ['ai-generated'],
  args: { goal: statGoal, onClose: fn() },
  beforeEach: ({ msw }) => {
    msw.use(signedIn, progress)
  },
} satisfies Meta<typeof GoalShareModal>

export default meta
type Story = StoryObj<typeof meta>

/** From a goal's menu, before it is reached: the link shows how far it got. */
export const InProgress: Story = {
  play: async ({ canvasElement }) => {
    const dialog = within(canvasElement.ownerDocument.body)
    await expect(await dialog.findByText('Working on a goal')).toBeVisible()
    await expect(dialog.getByText('531: best ≥ 100 catches (now 42)')).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Share' })).toBeVisible()
  },
}

/** A goal its logs reached: shared as reached. */
export const Reached: Story = {
  beforeEach: ({ msw }) => {
    msw.use(
      http.get('/goals/{id}/achievement', ({ response }) =>
        response(200).json({
          sourceId: statGoal.id,
          content: { kind: 'goal', trick: '531', metric: 'catches', stat: 'best', target: 100 },
        }),
      ),
    )
  },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement.ownerDocument.body).findByText('Goal reached!'),
    ).toBeVisible()
  },
}
