import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'
import { lists } from '../../.storybook/msw-handlers'
import headerImageUrl from '../content/blog/images/ink.webp'
import { ListHeaderImageModal } from './ListHeaderImageModal'

const meta = {
  component: ListHeaderImageModal,
  tags: ['ai-generated'],
  args: { list: lists[0], canReplace: true, onClose: fn() },
} satisfies Meta<typeof ListHeaderImageModal>

export default meta
type Story = StoryObj<typeof meta>

/** An owner opens the image picker on their private list. */
export const Empty: Story = {}

/** An owner can replace or remove the current image. */
export const ExistingImage: Story = {
  args: { list: { ...lists[0], headerImageUrl } },
}

/** An owner who lost publishing permission can remove the existing public header. */
export const RemoveOnly: Story = {
  args: { list: { ...lists[1], headerImageUrl }, canReplace: false },
}
