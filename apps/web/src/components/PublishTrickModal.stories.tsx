import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, waitFor, within } from 'storybook/test'
import { http, trick441 } from '../../.storybook/msw-handlers'
import { PublishTrickModal } from './PublishTrickModal'

const meta = {
  component: PublishTrickModal,
  tags: ['ai-generated'],
  parameters: { layout: 'fullscreen' },
  args: { trick: trick441, onClose: fn() },
} satisfies Meta<typeof PublishTrickModal>

export default meta
type Story = StoryObj<typeof meta>

const privateLinks = http.get('/tricks/{id}/links', ({ response }) =>
  response(200).json([
    {
      id: '01960000-0000-7000-8000-000000000204',
      kind: 'media',
      label: 'Practice',
      url: 'https://youtube.com/shorts/abcdefghijk',
      private: true,
    },
    {
      id: '01960000-0000-7000-8000-000000000205',
      kind: 'source',
      label: 'Tutorial',
      url: 'https://example.org/tutorial',
      private: true,
    },
  ]),
)

const preview = http.get('/tricks/{id}/publication', ({ response }) =>
  response(200).json({
    name: 'Shower variation',
    matches: [
      { id: '01960000-0000-7000-8000-000000000203', name: 'Shower', props: 3, canUse: true },
    ],
  }),
)

const dialogOf = async (canvasElement: HTMLElement) =>
  within(
    await within(canvasElement.ownerDocument.body).findByRole('dialog', {
      name: 'Publish to community',
    }),
  )

/** A suggested name and a nearby catalog entry help an author review a variation. */
export const ReviewsCommunityMatch: Story = {
  beforeEach: ({ msw }) => {
    msw.use(preview, privateLinks)
  },
  play: async ({ canvasElement }) => {
    const dialog = await dialogOf(canvasElement)
    await expect(await dialog.findByDisplayValue('Shower variation')).toBeVisible()
    await expect(dialog.getByRole('link', { name: 'Shower (3 props)' })).toBeVisible()
  },
}

/** Publishing submits the public fields and hands the published trick back to the page. */
export const PublishesVariation: Story = {
  beforeEach: ({ msw }) => {
    msw.use(
      preview,
      privateLinks,
      http.post('/tricks/{id}/publication', async ({ request, response }) => {
        const body = await request.json()
        await expect(body.publicLinkIds).toEqual(['01960000-0000-7000-8000-000000000205'])
        await expect(body.name).toBe('Shower variation')
        await expect(body.description).toBe('A higher third throw.')
        return response(200).json({
          ...trick441,
          name: body.name,
          description: body.description,
          community: true,
          owned: false,
          publishedBy: 'juggler',
        })
      }),
    )
  },
  play: async ({ args, canvasElement, userEvent }) => {
    const dialog = await dialogOf(canvasElement)
    await dialog.findByDisplayValue('Shower variation')
    const tutorial = await dialog.findByRole('checkbox', { name: /Tutorial/ })
    await expect(tutorial).not.toBeChecked()
    await expect(dialog.getByRole('checkbox', { name: /Practice/ })).not.toBeChecked()
    await userEvent.click(tutorial)
    await userEvent.type(
      dialog.getByRole('textbox', { name: 'Public description' }),
      'A higher third throw.',
    )
    await userEvent.click(dialog.getByRole('button', { name: 'Publish trick' }))
    await waitFor(() => expect(args.onClose).toHaveBeenCalled())
  },
}

/** A rate limit leaves the public name and description available for another attempt. */
export const PublicationLimitReached: Story = {
  beforeEach: ({ msw }) => {
    msw.use(
      preview,
      http.post('/tricks/{id}/publication', ({ response }) =>
        response(429).json({
          type: 'about:blank',
          detail: 'Publishing limit reached. Try again tomorrow.',
        }),
      ),
    )
  },
  play: async ({ canvasElement, userEvent }) => {
    const dialog = await dialogOf(canvasElement)
    await dialog.findByDisplayValue('Shower variation')
    await userEvent.type(
      dialog.getByRole('textbox', { name: 'Public description' }),
      'My variation.',
    )
    await userEvent.click(dialog.getByRole('button', { name: 'Publish trick' }))
    await expect(await dialog.findByText('Could not publish the trick')).toBeVisible()
    await expect(dialog.getByRole('textbox', { name: 'Public description' })).toHaveValue(
      'My variation.',
    )
  },
}

/** Choosing an existing entry shows the consequences before sending the merge. */
export const ConfirmsCommunityVersion: Story = {
  args: { mode: 'use' },
  beforeEach: ({ msw }) => {
    msw.use(preview)
  },
  play: async ({ canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body)
    const dialog = within(await body.findByRole('dialog', { name: 'Use community version' }))
    await userEvent.click(
      await dialog.findByRole('button', { name: 'Use this version of Shower (3 props)' }),
    )
    await expect(
      dialog.getByText(/practice data, personal notes, tags, and list entries move/i),
    ).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Use community version' })).toBeEnabled()
  },
}

/** Confirming replaces the private entry with the selected community trick. */
export const UsesCommunityVersion: Story = {
  args: { mode: 'use' },
  beforeEach: ({ msw }) => {
    msw.use(
      preview,
      http.post('/tricks/{id}/use-community', async ({ request, response }) => {
        const { targetId } = await request.json()
        await expect(targetId).toBe('01960000-0000-7000-8000-000000000203')
        return response(200).json({
          ...trick441,
          id: targetId,
          name: 'Shower',
          community: true,
          owned: false,
        })
      }),
    )
  },
  play: async ({ args, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body)
    const dialog = within(await body.findByRole('dialog', { name: 'Use community version' }))
    await userEvent.click(
      await dialog.findByRole('button', { name: 'Use this version of Shower (3 props)' }),
    )
    await userEvent.click(dialog.getByRole('button', { name: 'Use community version' }))
    await waitFor(() => expect(args.onClose).toHaveBeenCalled())
  },
}
