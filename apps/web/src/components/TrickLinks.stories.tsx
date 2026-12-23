import type { Meta, StoryObj } from '@storybook/react-vite'
import type { TrickLink } from '../api/types'
import { expect, waitFor, within } from 'storybook/test'
import { http, signedIn, signedInUser, trick441 } from '../../.storybook/msw-handlers'
import { saveClip, deleteClip } from '../lib/localClips'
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
  play: async ({ canvas, userEvent }) => {
    await expect(await canvas.findByRole('link', { name: 'Tutorial' })).toHaveAttribute(
      'href',
      'https://instagram.com/p/Dbk8tuHool_/',
    )
    const autoLoad = localStorage.getItem('instagram-auto-load') === 'true'
    await expect(
      canvas.getAllByRole('button', { name: autoLoad ? /Collapse video/ : /Load the video/ }),
    ).toHaveLength(2)
    await userEvent.click((await canvas.findAllByRole('button', { name: /Video options for/ }))[0])
    await expect(
      await within(document.body).findByRole('menuitem', { name: 'Open on Instagram' }),
    ).toHaveAttribute('href', 'https://www.instagram.com/reel/DPTqhTwDEeb/')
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
    const body = within(document.body)
    await userEvent.click(await canvas.findByRole('button', { name: 'Video options for Tutorial' }))
    await userEvent.click(await body.findByRole('menuitem', { name: 'Edit start time' }))
    const field = await body.findByDisplayValue('0:00')
    await expect(
      canvas.getByRole('button', { name: /Tutorial.*Load the video from example.org/ }),
    ).toHaveAttribute('aria-expanded', 'false')
    await expect(canvas.queryByLabelText('0:00 · Tutorial')).toBeNull()
    await userEvent.clear(field)
    await userEvent.type(field, '1:25')
    await userEvent.click(body.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(field).not.toBeInTheDocument())
    await expect(canvas.getByText('Tutorial')).toBeVisible()
    await userEvent.click((await canvas.findAllByRole('button', { name: /Video options for/ }))[0])
    await expect(
      await within(document.body).findByRole('menuitem', { name: 'Open on example.org' }),
    ).toHaveAttribute('href', 'https://example.org/video.mp4#t=85')
    await expect(await body.findByText('Starts at 1:25')).toBeVisible()
  },
}

/** Add a timed YouTube link. The pasted cue is editable and share tokens stay out of the saved link. */
export const YouTubeMedia: Story = {
  args: { editing: true },
  beforeEach: ({ msw }) => {
    const links: TrickLink[] = []
    msw.use(
      http.get('/tricks/{id}/links', ({ response }) => response(200).json(links)),
      http.post('/tricks/{id}/links', async ({ request, response }) => {
        const input = await request.json()
        const link = { ...input, label: input.label ?? null }
        links.push(link)
        return response(201).json(link)
      }),
      http.put('/tricks/{id}/links/{linkId}/start', async ({ params, request, response }) => {
        const link = links.find((item) => item.id === params.linkId)!
        link.startSeconds = (await request.json()).startSeconds ?? undefined
        return response(200).json(link)
      }),
      http.delete('/tricks/{id}/links/{linkId}', ({ params, response }) => {
        links.splice(
          links.findIndex((item) => item.id === params.linkId),
          1,
        )
        return response(204).empty()
      }),
    )
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText('Link kind'))
    await userEvent.click(await within(document.body).findByRole('option', { name: 'Media' }))
    await userEvent.click(canvas.getByLabelText('Link URL'))
    await userEvent.paste('https://youtu.be/klfMQs0rLos?si=example&t=2')
    await expect(canvas.getByLabelText('Start time (m:ss)')).toHaveValue('0:02')
    await userEvent.click(canvas.getByRole('button', { name: 'Add link' }))
    await userEvent.click((await canvas.findAllByRole('button', { name: /Video options for/ }))[0])
    await expect(
      await within(document.body).findByRole('menuitem', { name: 'Open on YouTube' }),
    ).toHaveAttribute('href', 'https://www.youtube.com/watch?v=klfMQs0rLos&t=2s')
  },
}

/** A host can serve video without a file extension. Keep the original share link available. */
export const LinkedVideo: Story = {
  beforeEach: ({ msw }) => {
    msw.use(
      http.get('/tricks/{id}/links', ({ response }) =>
        response(200).json([
          {
            id: '01960000-0000-7000-8000-000000000205',
            kind: 'media',
            label: 'Cascade',
            url: 'https://media.example.org/watch/123?key=example',
            startSeconds: 2,
          },
        ]),
      ),
    )
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click((await canvas.findAllByRole('button', { name: /Video options for/ }))[0])
    await expect(
      await within(document.body).findByRole('menuitem', { name: 'Open on media.example.org' }),
    ).toHaveAttribute('href', 'https://media.example.org/watch/123?key=example')
    await expect(canvas.queryByLabelText('0:02 · Cascade')).toBeNull()
  },
}

/** A community reader can add a local clip or a personal video link. */
export const AddVideo: Story = {
  args: { trick: { ...trick441, owned: false, community: true } },
  beforeEach: ({ msw }) => msw.use(signedIn),
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body)
    const add = await canvas.findByRole('button', { name: 'Add video' })
    for (const name of ['Paste YouTube link', 'Paste Instagram link', 'Paste video link']) {
      await userEvent.click(add)
      await userEvent.click(await body.findByRole('menuitem', { name }))
      const dialog = within(await body.findByRole('dialog', { name }))
      const url = dialog.getByLabelText('Link URL')
      const cue = dialog.getByLabelText('Start time (m:ss)')
      if (name === 'Paste YouTube link') {
        await userEvent.click(url)
        await userEvent.paste('https://youtu.be/abcdefghijk?t=2')
        await expect(cue).toHaveValue('0:02')
      }
      if (name === 'Paste Instagram link') {
        await userEvent.click(url)
        await userEvent.paste('https://example.org/video')
        await userEvent.keyboard('{Enter}')
        await expect(await dialog.findByText(/direct Instagram post/)).toBeVisible()
      }
      await userEvent.keyboard('{Escape}')
    }
    await userEvent.click(add)
    await expect(await body.findByRole('menuitem', { name: 'Paste Instagram link' })).toBeVisible()
  },
}

const exampleTrick = {
  ...trick441,
  id: '01960000-0000-7000-8000-000000000211',
  owned: false,
  community: true,
}
/** A community trick can have catalog links, a personal video and a device-only clip. */
export const Visibility: Story = {
  args: { trick: exampleTrick },
  beforeEach: async ({ msw }) => {
    msw.use(
      signedIn,
      http.get('/tricks/{id}/links', ({ response }) =>
        response(200).json([
          {
            id: '01960000-0000-7000-8000-000000000208',
            kind: 'media',
            label: 'My practice session',
            url: 'https://youtube.com/shorts/abcdefghijk',
            private: true,
          },
          {
            id: '01960000-0000-7000-8000-000000000209',
            kind: 'media',
            label: 'Demonstration',
            url: 'https://example.org/demo.mp4',
          },
          {
            id: '01960000-0000-7000-8000-000000000210',
            kind: 'source',
            label: 'Tutorial',
            url: 'https://example.org/tutorial',
          },
        ]),
      ),
    )
    // Reuse the fixture key when a preview reloads without running cleanup.
    const video = new Blob(['sample'], { type: 'video/mp4' })
    const label = 'Evening practice at the gym'
    const clip = await saveClip(signedInUser.id, exampleTrick.id, video, label, 12, {
      id: 'example-clip',
      savedAt: '2026-01-01T00:00:00Z',
      video,
      label,
    })
    return () => deleteClip(signedInUser.id, exampleTrick.id, clip.id)
  },
  play: async ({ canvas, userEvent }) => {
    await expect(await canvas.findByRole('img', { name: 'Private' })).toBeVisible()
    await expect(canvas.getAllByRole('img', { name: 'Public' })).toHaveLength(2)
    await expect(await canvas.findByRole('img', { name: 'On this device' })).toBeVisible()
    await expect(canvas.getByRole('button', { name: 'Evening practice at the gym' })).toBeVisible()
    await expect(canvas.queryByLabelText('Remove link')).toBeNull()
    await userEvent.click(
      canvas.getByRole('button', { name: 'More actions for Evening practice at the gym' }),
    )
    await expect(
      await within(document.body).findByRole('menuitem', { name: /Delete local video/ }),
    ).toBeVisible()
    await userEvent.click(
      canvas.getByRole('button', { name: 'More actions for Evening practice at the gym' }),
    )
  },
}
