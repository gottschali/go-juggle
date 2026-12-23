import { ActionIcon, Group, Tooltip } from '@mantine/core'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { FullscreenIcon, MetronomeIcon } from '../icons'
import { ShortcutHint } from './ShortcutHint'

const meta = {
  component: ShortcutHint,
  tags: ['ai-generated'],
} satisfies Meta<typeof ShortcutHint>

export default meta
type Story = StoryObj<typeof meta>

/**
 * A toolbar's buttons with their keys: the hint goes inside the Tooltip,
 * around the button, and the button announces its key to screen readers.
 */
export const OnToolbarButtons: Story = {
  args: { shortcut: 'F', children: <span /> },
  render: () => (
    <Group gap={4} p="md">
      <Tooltip label="Metronome on (M)">
        <ShortcutHint shortcut="M">
          <ActionIcon size="lg" aria-label="Metronome">
            <MetronomeIcon size={18} />
          </ActionIcon>
        </ShortcutHint>
      </Tooltip>
      <Tooltip label="Full screen (F)">
        <ShortcutHint shortcut="F">
          <ActionIcon size="lg" aria-label="Full screen">
            <FullscreenIcon size={18} />
          </ActionIcon>
        </ShortcutHint>
      </Tooltip>
    </Group>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Full screen' })).toHaveAttribute(
      'aria-keyshortcuts',
      'F',
    )
  },
}
