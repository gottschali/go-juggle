import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, within } from 'storybook/test'
import {
  cascade,
  http,
  sharedTrick,
  sharedTrickList,
  signedIn,
  signedInAdmin,
} from '../../.storybook/msw-handlers'
import { listHref, publicProfileHref } from '../lib/routes'
import { TrickDetail } from './TrickDetail'

const communityTrick = {
  ...cascade,
  community: true,
  publishedBy: 'cascade-author',
  publisherProfilePublic: true,
  owned: false,
  description: 'Three props.',
  difficulty: 2,
}
const description = 'Alternate the throws between hands.'
const locked = 'The prop count is locked because another user has this trick in their library.'

const meta = {
  component: TrickDetail,
  tags: ['ai-generated'],
  parameters: { layout: 'fullscreen' },
  args: { trickId: communityTrick.id, onDeleted: fn() },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get('/tricks/{id}', ({ response }) => response(200).json(communityTrick)),
      http.get('/tricks/{id}/links', ({ response }) => response(200).json([])),
      http.get('/tricks/{id}/references', ({ response }) => response(200).json([])),
    )
  },
} satisfies Meta<typeof TrickDetail>

export default meta
type Story = StoryObj<typeof meta>

/** The community globe sits within the trick heading, with its label on focus. */
export const CommunityHeading: Story = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    const heading = await canvas.findByRole('heading', { name: /cascade/i })
    await expect(canvas.getByRole('link', { name: 'cascade-author' })).toHaveAttribute(
      'href',
      publicProfileHref('cascade-author'),
    )
    const globe = within(heading).getByRole('img', { name: 'Community' })
    await expect(canvas.queryByText('Difficulty 2/10')).toBeNull()
    await userEvent.hover(globe)
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByRole('tooltip', { name: 'Community' })).toBeVisible()
  },
}

/** A club trick thrown its own way says how, and opens in the animator thrown like that. */
export const ThrownInDoubles: Story = {
  beforeEach: ({ msw }) => {
    msw.use(
      http.get('/tricks/{id}', ({ response }) =>
        response(200).json({
          ...communityTrick,
          name: 'Cascade in doubles',
          prop: 'clubs',
          animation: { spin: { orient: '+z', axis: 'x', turns: 2 } },
        }),
      ),
    )
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await expect(await canvas.findByText('Clubs · Doubles')).toBeVisible()
    await userEvent.click(await canvas.findByRole('button', { name: 'Open in' }))
    const body = within(canvasElement.ownerDocument.body)
    const animator = await body.findByRole('menuitem', { name: 'Pattern Animator' })
    const href = new URL(animator.getAttribute('href')!, 'http://localhost')
    await expect(href.searchParams.get('prop')).toBe('club')
    await expect(JSON.parse(href.searchParams.get('spin')!)).toEqual({
      orient: '+z',
      axis: 'x',
      turns: 2,
    })
  },
}

/** Opened from a list of club tricks, a trick done with anything is shown, and shared, with clubs. */
export const FromAClubList: Story = {
  args: { listProp: 'clubs' },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get('/tricks/{id}', ({ response }) =>
        response(200).json({
          ...communityTrick,
          name: 'Three Ball Cascade',
          prop: null,
          animation: undefined,
        }),
      ),
    )
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await expect(await canvas.findByText('Clubs', { selector: 'p' })).toBeVisible()
    await userEvent.click(await canvas.findByRole('button', { name: 'Open in' }))
    const body = within(canvasElement.ownerDocument.body)
    const animator = await body.findByRole('menuitem', { name: 'Pattern Animator' })
    await expect(animator.getAttribute('href')).toContain('prop=club')
    await userEvent.keyboard('{Escape}')

    // what is shared opens it with clubs too, under the name on the page
    const share = fn(async (_data?: ShareData) => {})
    Object.defineProperty(navigator, 'share', { value: share, configurable: true })
    try {
      await userEvent.click(canvas.getByRole('button', { name: 'Share' }))
    } finally {
      Reflect.deleteProperty(navigator, 'share')
    }
    const shared = share.mock.calls[0][0]!
    await expect(shared.title).toBe('Three Club Cascade')
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent(shared.title!)
    await expect(new URL(shared.url!).searchParams.get('prop')).toBe('clubs')
  },
}

/** A registered user can report a community trick using their account's email. */
export const ReportCommunityTrick: Story = {
  beforeEach: ({ msw }) => {
    msw.use(
      signedIn,
      http.post('/feedback', async ({ request, response }) => {
        const { trickId, email } = await request.json()
        expect(trickId).toBe(communityTrick.id)
        expect(email).toBeUndefined()
        return response(204).empty()
      }),
    )
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(await canvas.findByRole('button', { name: /more actions/i }))
    await userEvent.click(await body.findByRole('menuitem', { name: 'Suggest a change or report' }))
    const dialog = within(await body.findByRole('dialog', { name: 'Suggest a change or report' }))
    // The form is a chunk of its own.
    await expect(
      await dialog.findByText('About Cascade', undefined, { timeout: 10_000 }),
    ).toBeVisible()
    await expect(await dialog.findByText(/sent with your account/i)).toBeVisible()
    await expect(dialog.queryByLabelText('Your email')).toBeNull()
    await userEvent.type(
      dialog.getByRole('textbox', { name: /your feedback/i }),
      'Please add a source.',
    )
    await userEvent.click(dialog.getByRole('button', { name: 'Send feedback' }))
    await expect(await dialog.findByText("Thanks, it's on its way")).toBeVisible()
    await userEvent.click(dialog.getByRole('button', { name: 'Send another' }))
  },
}

/** A moderator can correct a siteswap without changing its prop count. */
export const EditCommunityTrick: Story = {
  beforeEach: ({ msw }) => {
    const trick = { ...communityTrick }
    msw.use(
      signedInAdmin,
      http.get('/tricks/{id}', ({ response }) => response(200).json(trick)),
      http.put('/tricks/{id}', async ({ request, response }) => {
        const fields = await request.json()
        trick.description = fields.description ?? ''
        trick.siteswap = fields.siteswap ?? null
        return response(200).json(trick)
      }),
    )
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Edit trick' }))
    const field = canvas.getByRole('textbox', { name: 'Description' })
    await userEvent.clear(field)
    await userEvent.paste(description)
    const siteswap = canvas.getByLabelText('Notation')
    await userEvent.clear(siteswap)
    await userEvent.type(siteswap, '441')
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }))
    const [saved] = await canvas.findAllByRole('link', { name: '441' })
    await expect(saved).toBeVisible()
    await expect(canvas.getByText(description, { selector: 'p' })).toBeVisible()
  },
}

/** A different prop count is rejected when the community trick is in use. */
export const UsedCommunityTrick: Story = {
  beforeEach: ({ msw }) => {
    msw.use(
      signedInAdmin,
      http.put('/tricks/{id}', ({ response }) =>
        response('default').json({ type: 'about:blank', detail: locked }, { status: 409 }),
      ),
    )
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Edit trick' }))
    const field = canvas.getByLabelText('Notation')
    await userEvent.clear(field)
    await userEvent.type(field, '4')
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }))
    await expect(await canvas.findByText(locked)).toBeVisible()
  },
}

/** A list visitor can see where a trick came from and find the private copy action. */
export const SharedListVisitor: Story = {
  args: { trickId: sharedTrick.id, listId: sharedTrickList.id },
  beforeEach: ({ msw }) => {
    msw.use(
      signedIn,
      http.get('/lists/{id}', ({ response }) => response(200).json(sharedTrickList)),
      http.get('/lists/{id}/tricks/{trickId}', ({ response, params }) => {
        expect(params.id).toBe(sharedTrickList.id)
        expect(params.trickId).toBe(sharedTrick.id)
        return response(200).json(sharedTrick)
      }),
      http.get('/tricks/{id}/links', ({ request, response }) => {
        expect(new URL(request.url).searchParams.get('listId')).toBe(sharedTrickList.id)
        return response(200).json([
          {
            id: sharedTrick.id,
            label: 'Cascade tutorial',
            url: 'https://example.test/cascade',
            kind: 'source',
          },
        ])
      }),
    )
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await expect(await canvas.findByRole('heading', { name: 'Learning cascade' })).toBeVisible()
    await expect(await canvas.findByRole('link', { name: 'Cascade tutorial' })).toBeVisible()
    await expect(await canvas.findByRole('link', { name: sharedTrickList.name })).toHaveAttribute(
      'href',
      listHref(sharedTrickList.id),
    )
    await expect(canvas.getByRole('button', { name: /^Add$/ })).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: /more actions/i }))
    const menu = within(await within(canvasElement.ownerDocument.body).findByRole('menu'))
    await expect(await menu.findByRole('menuitem', { name: 'Copy to my library' })).toBeVisible()
    await userEvent.keyboard('{Escape}')
  },
}

/** A shared trick the viewer practised earlier still shows what they recorded on it. */
export const SharedTrickWithMyData: Story = {
  args: { trickId: sharedTrick.id },
  beforeEach: ({ msw }) => {
    msw.use(
      signedIn,
      http.get('/tricks/{id}', ({ response }) =>
        response(200).json({ ...sharedTrick, hasMyData: true }),
      ),
      http.get('/tricks/{id}/note', ({ response }) =>
        response(200).json({ note: 'Elbows in.', difficulty: null, updatedAt: null }),
      ),
    )
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('My notes')).toBeVisible()
    await expect(canvas.getByRole('button', { name: /^Add$/ })).toBeVisible()
  },
}

/** Saving a community trick makes list and routine destinations available. */
export const SavingToTheLibrary: Story = {
  beforeEach: ({ msw }) => {
    let saved = false
    msw.use(
      signedIn,
      http.get('/tricks/{id}/library', ({ response }) =>
        saved
          ? response(200).json({ archived: false })
          : response(404).json({ type: 'about:blank', detail: 'Trick not in library' }),
      ),
      http.post('/tricks/{id}/library', ({ response }) => {
        saved = true
        return response(204).empty()
      }),
    )
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    // Until the session check answers, the signed-out Add shows, and React
    // replaces it once the user loads: wait for the signed-in actions.
    await canvas.findByRole('button', { name: /^Queue/ })
    await userEvent.click(await canvas.findByRole('button', { name: /^Add$/ }))
    const saved = await canvas.findByRole('button', { name: /^Saved/ }, { timeout: 5000 })
    await userEvent.click(saved)
    const menu = within(await within(canvasElement.ownerDocument.body).findByRole('menu'))
    await expect(await menu.findByText('Add to a list')).toBeVisible()
    await expect(await menu.findByRole('menuitem', { name: 'Morning warm-up' })).toBeVisible()
  },
}
