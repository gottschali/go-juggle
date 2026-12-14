import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { http, signedIn } from '../../.storybook/msw-handlers'
import { RecordGoals } from './TrickGoals'

const record = {
  metric: 'catches' as const,
  jugglers: 167,
  median: 230,
  p75: 900,
  best: 8300,
  holder: 'Robin Example',
  holderCountry: 'no',
  performedOn: '2016-10-29',
  url: 'https://www.juggling-records.com/view_record?r=1',
}

const meta = {
  component: RecordGoals,
  tags: ['ai-generated'],
  args: { trickId: 'trick', goals: [], stats: [] },
  beforeEach: ({ msw }) => {
    msw.use(
      signedIn,
      http.get('/tricks/{id}/records', ({ response }) => response(200).json({ records: [record] })),
    )
  },
} satisfies Meta<typeof RecordGoals>

export default meta
type Story = StoryObj<typeof meta>

/** What others have reached, as goals; the record holder is named only on request. */
export const Suggestions: Story = {
  play: async ({ canvas, userEvent }) => {
    await expect(await canvas.findByRole('button', { name: 'Typical (230 c.)' })).toBeVisible()
    await expect(canvas.queryByText(/Robin Example/)).toBeNull()
    await userEvent.click(canvas.getByRole('button', { name: 'Show name' }))
    await expect(canvas.getByText(/Record by Robin Example from Norway, 2016/)).toBeVisible()
  },
}
