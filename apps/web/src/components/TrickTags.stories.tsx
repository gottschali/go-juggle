import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, waitFor, within } from 'storybook/test'
import { http, tags, trick531, signedIn } from '../../.storybook/msw-handlers'
import { TrickTags } from './TrickTags'

const meta = {
  component: TrickTags,
  tags: ['ai-generated'],
  args: { trick: trick531, assigned: tags.slice(0, 2) },
} satisfies Meta<typeof TrickTags>

export default meta
type Story = StoryObj<typeof meta>

/** A trick's tags on its page: each removable after a confirmation, plus the add button. */
export const Tagged: Story = {
  play: async ({ canvas, canvasElement, userEvent, msw }) => {
    let removed = ''
    msw.use(
      http.delete('/tricks/{id}/tags/{tagId}', ({ params }) => {
        removed = String(params.tagId)
      }),
    )
    await userEvent.click(canvas.getByRole('button', { name: 'Remove multiplex' }))
    // Taking a tag off asks first.
    const body = within(canvasElement.ownerDocument.body)
    const dialog = await body.findByRole('dialog', { name: 'Remove the tag "multiplex"?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(removed).toBe(tags[1].id))
  },
}

/** No tags yet; the picker offers the user's other tags, or a new one. */
export const Untagged: Story = {
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
  },
  args: { assigned: [] },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Tag 531' }))
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.type(await body.findByPlaceholderText('Tag name'), 'perf')
    await expect(await body.findByRole('option', { name: 'performance' })).toBeVisible()
  },
}

/**
 * On a phone: bigger targets, and the picker is a bottom sheet with the tags
 * as buttons, which stays above the keyboard while typing narrows them.
 */
export const OnAPhone: Story = {
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
  },
  args: { assigned: [] },
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  play: async ({ canvas, canvasElement, userEvent, msw }) => {
    let assigned = ''
    msw.use(
      http.post('/tricks/{id}/tags/{tagId}', ({ params, response }) => {
        assigned = String(params.tagId)
        return response(204).empty()
      }),
    )
    await userEvent.click(canvas.getByRole('button', { name: 'Tag 531' }))
    const body = within(canvasElement.ownerDocument.body)
    const sheet = await body.findByRole('dialog', { name: 'Tag 531' })
    await userEvent.type(within(sheet).getByRole('textbox', { name: 'Tag name' }), 'perf')
    await userEvent.click(within(sheet).getByRole('button', { name: 'performance' }))
    await waitFor(() => expect(assigned).not.toBe(''))
  },
}

/** On a trick's page: each tag links to the library filtered to the tricks carrying it. */
export const Linked: Story = {
  args: { linked: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('link', { name: tags[0].name })).toHaveAttribute(
      'href',
      `/apps/tricks?tag=${tags[0].id}`,
    )
  },
}
