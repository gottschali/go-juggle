import { ActionIcon, Button, Group } from '@mantine/core'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { recordingColor } from '../colors'
import { FullscreenIcon, MetronomeIcon, PlayIcon, StopIcon } from '../icons'
import { ShortcutHint } from './ShortcutHint'

const meta = {
  component: ShortcutHint,
  tags: ['ai-generated'],
} satisfies Meta<typeof ShortcutHint>

export default meta
type Story = StoryObj<typeof meta>

/**
 * A toolbar's icon buttons, as in the animator: each names what it does in
 * `label`, so its tooltip says that and its key, and the button announces
 * its key to screen readers.
 */
export const OnToolbarButtons: Story = {
  args: { shortcut: 'F', children: <span /> },
  render: () => (
    <Group gap={4} p="md">
      <ShortcutHint shortcut="M" label="Metronome on">
        <ActionIcon size="lg" aria-label="Metronome">
          <MetronomeIcon size={18} />
        </ActionIcon>
      </ShortcutHint>
      <ShortcutHint shortcut="F" label="Full screen">
        <ActionIcon size="lg" aria-label="Full screen">
          <FullscreenIcon size={18} />
        </ActionIcon>
      </ShortcutHint>
    </Group>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Full screen' })).toHaveAttribute(
      'aria-keyshortcuts',
      'F',
    )
  },
}

/**
 * Several keys doing the same, as Space and K for play: the legend shows
 * the shortest, the tooltip and screen readers get them all.
 */
export const AlternativeKeys: Story = {
  args: { shortcut: ['Space', 'K'], label: 'Play', children: <span /> },
  render: (args) => (
    <Group p="md">
      <ShortcutHint {...args}>
        <ActionIcon size="lg" variant="filled" aria-label="Play">
          <PlayIcon size={18} />
        </ActionIcon>
      </ShortcutHint>
    </Group>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Play' })).toHaveAttribute(
      'aria-keyshortcuts',
      'Space K',
    )
  },
}

/**
 * A button with its own text, as the video tools' Stop: no tooltip, and the
 * legend takes the button's colour, so it reads on a filled one.
 */
export const OnTextButton: Story = {
  args: { shortcut: 'Space', children: <span /> },
  render: (args) => (
    <Group p="md">
      <ShortcutHint shortcut={args.shortcut}>
        <Button color={recordingColor} leftSection={<StopIcon />}>
          Stop
        </Button>
      </ShortcutHint>
    </Group>
  ),
  play: async ({ canvas }) => {
    // the legend is hidden, so it is not part of the button's name
    await expect(canvas.getByRole('button', { name: 'Stop' })).toHaveAttribute(
      'aria-keyshortcuts',
      'Space',
    )
  },
}

/**
 * A control whose text is its key, as a pad's arrow or the game's keypad:
 * no legend repeats it, the control only announces it, in the name
 * `aria-keyshortcuts` gives the key.
 */
export const ControlShowsItsKey: Story = {
  args: { shortcut: '↑', children: <span /> },
  render: (args) => (
    <Group p="md">
      <ShortcutHint shortcut={args.shortcut}>
        <ActionIcon size="lg" variant="default" aria-label="Move up">
          ↑
        </ActionIcon>
      </ShortcutHint>
    </Group>
  ),
  play: async ({ canvas }) => {
    const button = canvas.getByRole('button', { name: 'Move up' })
    await expect(button).toHaveAttribute('aria-keyshortcuts', 'ArrowUp')
    await expect(button).toHaveTextContent(/^↑$/)
  },
}
