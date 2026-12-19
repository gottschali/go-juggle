import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { http, signedIn } from '../../.storybook/msw-handlers'
import { RecordGoals } from './TrickGoals'

const record = {
  metric: 'catches' as const,
  prop: 'balls' as const,
  jugglers: 167,
  median: 230,
  p75: 900,
  best: 8300,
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

/** What others have reached, as goals, with a link to the record. */
export const Suggestions: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('button', { name: 'Typical (230 c.)' })).toBeVisible()
    await expect(canvas.getByText(/Record by a juggler from Norway, 2016/)).toBeVisible()
    await expect(canvas.getByRole('link', { name: /Juggling Records/ })).toHaveAttribute(
      'href',
      record.url,
    )
  },
}
