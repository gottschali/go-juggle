import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { expect, fn, waitFor, within } from 'storybook/test'
import {
  cascade,
  communityBox,
  frequentSuggestions,
  guestUser,
  http,
  signedIn,
} from '../../.storybook/msw-handlers'
import { TrickPicker } from './TrickPicker'

const meta = {
  component: TrickPicker,
  tags: ['ai-generated'],
  args: { value: '', onChange: fn() },
  // Controlled, as in the log form: the picked trick follows the picker.
  render: function Render(args) {
    const [picked, setPicked] = useState<string>()
    return (
      <TrickPicker
        {...args}
        value={picked ?? args.value}
        onChange={(value, label) => {
          args.onChange(value, label)
          setPicked(value)
        }}
      />
    )
  },
} satisfies Meta<typeof TrickPicker>

export default meta
type Story = StoryObj<typeof meta>

/** Tricks practiced often are one tap away while logging practice. */
export const RecentChips: Story = {
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
  },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(await canvas.findByText('Cascade'))
    await expect(args.onChange).toHaveBeenCalledWith(cascade.id, 'Cascade')
  },
}

/** A trick already picked. */
export const Picked: Story = { args: { value: cascade.id } }

/** In a plan, leaving out the tricks it already has. */
export const Excluding: Story = { args: { exclude: new Set([cascade.id]) } }

/** A search from the quick picker carries the typed name into Community. */
export const SearchCommunity: Story = {
  beforeEach: ({ msw }) => {
    msw.use(http.get('/auth/me', ({ response }) => response(200).json(guestUser)))
  },
  play: async ({ canvas, canvasElement, userEvent, args }) => {
    const input = canvas.getByRole('textbox', { name: 'Trick' })
    await userEvent.click(input)
    await userEvent.type(input, 'Box')
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(await body.findByRole('option', { name: 'Search community' }))
    const dialog = within(await body.findByRole('dialog', { name: 'Find a trick' }))
    await expect(dialog.getByRole('tab', { name: 'Community' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    await expect(dialog.getByRole('textbox', { name: 'Search' })).toHaveValue('Box')
    await userEvent.click(await dialog.findByRole('button', { name: 'Select: Box' }))
    await expect(args.onChange).toHaveBeenCalledWith(communityBox.id, 'Box')
    await waitFor(() => expect(canvas.getByRole('textbox', { name: 'Trick' })).toHaveValue('Box'))
  },
}

/** Regularly practiced tricks rank ahead of the most recent one. */
export const FrequentSuggestions: Story = {
  beforeEach: ({ msw }) => {
    msw.use(
      signedIn,
      http.get('/tricks/least-recent', ({ response }) => response(200).json(frequentSuggestions)),
    )
  },
  play: async ({ canvas }) => {
    const suggestions = within(await canvas.findByRole('group', { name: 'Practice suggestions' }))
    await expect(suggestions.getAllByRole('checkbox')[0]).toHaveAccessibleName('Cascade')
  },
}
