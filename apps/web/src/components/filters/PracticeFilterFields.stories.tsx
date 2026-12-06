import type { Meta, StoryObj } from '@storybook/react-vite'
import { PracticeFilterFields } from './PracticeFilterFields'

const meta = {
  component: PracticeFilterFields,
  tags: ['ai-generated'],
  args: { onChange: () => {} },
} satisfies Meta<typeof PracticeFilterFields>

export default meta
type Story = StoryObj<typeof meta>

/** In the library, combine a hand-specific catches range with a week of practice. */
export const CatchesOnOneHand: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  args: {
    value: {
      record: { metric: 'catches', side: 'left', min: 100, max: 250 },
      practiced: { mode: 'during', from: '2026-10-12', through: '2026-10-18' },
    },
  },
}
