import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { http, trick441 } from '../../.storybook/msw-handlers'
import { TrickLinks } from './TrickLinks'

const meta = {
  component: TrickLinks,
  tags: ['ai-generated'],
  args: { trick: trick441, editing: false },
} satisfies Meta<typeof TrickLinks>
export default meta
type Story = StoryObj<typeof meta>

/** A reel and a post load independently. A source on the same host remains a link. */
export const InstagramMedia: Story = {
  beforeEach: ({ msw }) => {
    msw.use(
      http.get('/tricks/{id}/links', ({ response }) =>
        response(200).json([
          {
            id: '01960000-0000-7000-8000-000000000201',
            kind: 'media',
            label: 'Reel',
            url: 'https://instagram.com/reel/DPTqhTwDEeb/?igsh=example',
          },
          {
            id: '01960000-0000-7000-8000-000000000202',
            kind: 'media',
            label: 'Post',
            startSeconds: 5,
            url: 'https://www.instagram.com/p/Dbk8tuHool_/',
          },
          {
            id: '01960000-0000-7000-8000-000000000203',
            kind: 'source',
            label: 'Tutorial',
            url: 'https://instagram.com/p/Dbk8tuHool_/',
          },
        ]),
      ),
    )
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('link', { name: 'Tutorial' })).toHaveAttribute(
      'href',
      'https://instagram.com/p/Dbk8tuHool_/',
    )
    const autoLoad = localStorage.getItem('instagram-auto-load') === 'true'
    await expect(
      canvas.getAllByRole('button', { name: autoLoad ? /Hide video/ : /Load the video/ }),
    ).toHaveLength(2)
    await expect(canvas.getAllByRole('link', { name: /Open on Instagram/ })[0]).toHaveAttribute(
      'href',
      'https://www.instagram.com/reel/DPTqhTwDEeb/',
    )
    if (autoLoad) {
      await expect(canvas.getByTitle('Reel')).toHaveAttribute(
        'src',
        'https://www.instagram.com/reel/DPTqhTwDEeb/embed/',
      )
    } else {
      await expect(canvas.queryByTitle('Reel')).toBeNull()
    }
  },
}

/** The same link can be retimed without removing it or changing its label. */
export const EditVideoStart: Story = {
  args: { editing: true },
  beforeEach: ({ msw }) => {
    const video = {
      id: '01960000-0000-7000-8000-000000000204',
      kind: 'media' as const,
      label: 'Tutorial',
      url: 'https://example.org/video.mp4',
    }
    let startSeconds: number | undefined = 0
    msw.use(
      http.get('/tricks/{id}/links', ({ response }) =>
        response(200).json([{ ...video, startSeconds }]),
      ),
      http.put('/tricks/{id}/links/{linkId}/start', async ({ request, response }) => {
        startSeconds = (await request.json()).startSeconds ?? undefined
        return response(200).json({ ...video, startSeconds })
      }),
    )
  },
  play: async ({ canvas, userEvent }) => {
    const field = await canvas.findByDisplayValue('0:00')
    await userEvent.clear(field)
    await userEvent.type(field, '1:25')
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }))
    await expect(await canvas.findByRole('link', { name: '1:25 · Tutorial' })).toHaveAttribute(
      'href',
      'https://example.org/video.mp4#t=85',
    )
  },
}
