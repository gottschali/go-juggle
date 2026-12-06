import type { Meta, StoryObj } from '@storybook/react-vite'
import { PatternConditions } from './PatternConditions'

const meta = {
  component: PatternConditions,
  tags: ['ai-generated'],
} satisfies Meta<typeof PatternConditions>

export default meta
type Story = StoryObj<typeof meta>

/** A condition on a phone, where the field needs room for its full name. */
export const OnAPhone: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  args: { value: [{ field: 'orbits', op: '=', value: 1 }], onChange: () => {} },
}
