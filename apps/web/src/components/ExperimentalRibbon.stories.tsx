import { Select } from '@mantine/core'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { ExperimentalRibbon } from './ExperimentalRibbon'

const meta = {
  component: ExperimentalRibbon,
  tags: ['ai-generated'],
  args: {
    children: <Select label="Sort by" data={['Props', 'Period', 'Difficulty']} w={220} />,
  },
} satisfies Meta<typeof ExperimentalRibbon>

export default meta
type Story = StoryObj<typeof meta>

/** A control that isn't stable yet, flagged where it is. */
export const Default: Story = {}

/** With its own word, e.g. for a sort that's a heuristic. */
export const CustomLabel: Story = { args: { label: 'Heuristic' } }
