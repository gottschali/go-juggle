import type { Meta, StoryObj } from '@storybook/react-vite'
import { http } from 'msw'
import { expect, waitFor, within } from 'storybook/test'
import { tags, trick531 } from '../../.storybook/msw-handlers'
import { TrickTags } from './TrickTags'

const meta = {
  component: TrickTags,
  tags: ['ai-generated'],
  args: { trick: trick531, assigned: tags.slice(0, 2) },
} satisfies Meta<typeof TrickTags>

export default meta
type Story = StoryObj<typeof meta>

/** A trick's tags in a library row: each removable, plus the add button. */
export const Tagged: Story = {
  play: async ({ canvas, userEvent, msw }) => {
    let removed = ''
    msw.use(
      http.delete('/api/v1/tricks/:trickId/tags/:tagId', ({ params }) => {
        removed = String(params.tagId)
      }),
    )
    await userEvent.click(canvas.getByRole('button', { name: 'Remove multiplex' }))
    await waitFor(() => expect(removed).toBe(tags[1].id))
  },
}

/** No tags yet; the picker offers the user's other tags, or a new one. */
export const Untagged: Story = {
  args: { assigned: [] },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Tag 531' }))
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.type(await body.findByPlaceholderText('Tag name'), 'perf')
    await expect(await body.findByRole('option', { name: 'performance' })).toBeVisible()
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
