import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, waitFor, within } from 'storybook/test'
import {
  cascade,
  communityBox,
  communityPickerCatalog,
  libraryRows,
} from '../../.storybook/msw-handlers'
import { TrickSearchModal } from './TrickSearchModal'

const meta = {
  component: TrickSearchModal,
  tags: ['ai-generated'],
  args: { opened: true, onClose: fn(), onPick: fn(), rows: libraryRows },
} satisfies Meta<typeof TrickSearchModal>

export default meta
type Story = StoryObj<typeof meta>

/** The trick picker's advanced search: every trick, filterable; a click picks it and closes. */
export const Picking: Story = {
  play: async ({ canvasElement, userEvent, args }) => {
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'))
    await userEvent.click(await dialog.findByText('Shower'))
    await waitFor(() => expect(args.onPick).toHaveBeenCalled())
    await expect(args.onClose).toHaveBeenCalled()
  },
}

/** Community uses the same filter layout and keeps the text entered in My library. */
export const CommunityFilters: Story = {
  play: async ({ canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body)
    const dialog = within(await body.findByRole('dialog'))
    await expect(dialog.getByRole('tab', { name: 'My library' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    await expect(dialog.getByLabelText('Tags')).toBeVisible()
    await expect(dialog.queryByRole('button', { name: 'Select Box' })).toBeNull()
    await userEvent.type(dialog.getByRole('textbox', { name: 'Search' }), 'Box')
    await userEvent.click(dialog.getByRole('tab', { name: 'Community' }))
    await expect(dialog.getByRole('textbox', { name: 'Search' })).toHaveValue('Box')
    await expect(dialog.getByRole('combobox', { name: 'Props' })).toBeVisible()
    const catalog = within(dialog.getByRole('tabpanel', { name: 'Community' }))
    await expect(catalog.queryByLabelText('Tags')).toBeNull()
    await expect(dialog.getByRole('button', { name: 'Advanced' })).toBeVisible()
    await expect(await dialog.findByRole('button', { name: 'Select Box' })).toBeVisible()
    await userEvent.click(catalog.getByRole('combobox', { name: 'Props' }))
    await userEvent.click(await body.findByRole('option', { name: /^3$/ }))
    await userEvent.click(dialog.getByRole('tab', { name: 'My library' }))
    await userEvent.click(dialog.getByRole('tab', { name: 'Community' }))
    // The props filter keeps its choice: its pill, not a row's prop count.
    await expect(catalog.getByText('3', { selector: '.mantine-Pill-label' })).toBeVisible()
    await userEvent.click(dialog.getByRole('button', { name: 'Clear filters' }))
    await expect(dialog.getByRole('textbox', { name: 'Search' })).toHaveValue('')
  },
}

/** A plan can select several community tricks while excluding its existing entries. */
export const AddingFromCommunity: Story = {
  args: { multiple: true, exclude: new Set([cascade.id]) },
  beforeEach: ({ msw }) => {
    msw.use(communityPickerCatalog)
  },
  play: async ({ canvasElement, userEvent, args }) => {
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'))
    await userEvent.click(dialog.getByRole('tab', { name: 'Community' }))
    await expect(
      await dialog.findByRole('button', { name: 'Already added Cascade' }),
    ).toBeDisabled()
    await expect(dialog.queryByRole('button', { name: /441/ })).toBeNull()
    await userEvent.click(await dialog.findByRole('button', { name: 'Select Box' }))
    await expect(args.onPick).toHaveBeenCalledWith(communityBox)
    await expect(dialog.getByRole('button', { name: 'Already added Box' })).toBeDisabled()
    await expect(dialog.getByText('1 added')).toBeVisible()
    await userEvent.click(dialog.getByRole('button', { name: 'Done' }))
    await expect(args.onClose).toHaveBeenCalled()
  },
}
