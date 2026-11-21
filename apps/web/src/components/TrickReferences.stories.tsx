import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { http, trick531 } from '../../.storybook/msw-handlers'
import { SamePatternTricks } from './TrickReferences'

// The user keeps 531 twice: as an unnamed trick and as "Shower-ish".
const named531 = { ...trick531, id: '01960000-0000-7000-8000-000000000199', name: 'Shower-ish' }

const meta = {
  component: SamePatternTricks,
  tags: ['ai-generated'],
  args: { trick: trick531 },
  beforeEach({ msw }) {
    msw.use(
      http.get('/tricks/{id}/pattern', ({ response }) =>
        response(200).json({
          pattern: '531',
          stats: [],
          trickCount: 2,
          tricks: [trick531, named531],
        }),
      ),
    )
  },
} satisfies Meta<typeof SamePatternTricks>

export default meta
type Story = StoryObj<typeof meta>

/**
 * On the page of a trick the user keeps under another name too: the other
 * is linked. Merging them is in the trick's menu (MergeWithTricksModal).
 */
export const OtherTricksOfThePattern: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('link', { name: 'Shower-ish' })).toBeVisible()
  },
}
