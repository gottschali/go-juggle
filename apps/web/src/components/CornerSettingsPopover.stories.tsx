import { Paper, Stack, Switch, Text } from '@mantine/core'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'
import { CornerSettingsPopover } from './CornerSettingsPopover'

const meta = {
  component: CornerSettingsPopover,
  tags: ['ai-generated'],
  args: {
    label: 'Graph settings',
    settings: (
      <Stack gap="xs">
        <Switch label="Show labels" defaultChecked />
        <Switch label="Ground states only" />
      </Stack>
    ),
    children: (
      <Paper h={200} w={320} p="md">
        <Text c="dimmed">A state graph</Text>
      </Paper>
    ),
  },
} satisfies Meta<typeof CornerSettingsPopover>

export default meta
type Story = StoryObj<typeof meta>

/** A visualization's settings behind a gear in its corner, shown on hover. */
export const Default: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Graph settings' }))
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByRole('switch', { name: 'Show labels' })).toBeChecked()
  },
}
