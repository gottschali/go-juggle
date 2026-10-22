import { Text } from '@mantine/core'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { ResponsiveDataTable } from './ResponsiveDataTable'

interface Record_ {
  id: string
  pattern: string
  props: number
  period: number
}

const records: Record_[] = [
  { id: '1', pattern: '531', props: 3, period: 3 },
  { id: '2', pattern: '441', props: 3, period: 3 },
  { id: '3', pattern: '97531', props: 5, period: 5 },
  { id: '4', pattern: '744', props: 5, period: 3 },
]

const meta = {
  component: ResponsiveDataTable<Record_>,
  tags: ['ai-generated'],
  args: {
    records,
    columns: [
      { accessor: 'pattern', title: 'Pattern' },
      { accessor: 'props', title: 'Props' },
      { accessor: 'period', title: 'Period' },
    ],
    renderCard: (r: Record_) => (
      <Text size="sm">
        <b>{r.pattern}</b>: {r.props} props, period {r.period}
      </Text>
    ),
  },
} satisfies Meta<typeof ResponsiveDataTable<Record_>>

export default meta
type Story = StoryObj<typeof meta>

/** On a wide screen it's mantine-datatable's table, unchanged. */
export const Table: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('table')).toBeVisible()
  },
}

/** On a phone each row is a card: what identifies the record first, then the rest. */
export const OnAPhone: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
}
