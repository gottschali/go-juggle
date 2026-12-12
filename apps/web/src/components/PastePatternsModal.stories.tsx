import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, within } from 'storybook/test'
import { http, trick441 } from '../../.storybook/msw-handlers'
import type { PatternLineResult } from '../api/types'
import { PastePatternsModal } from './PastePatternsModal'

const meta = {
  component: PastePatternsModal,
  tags: ['ai-generated'],
  parameters: { layout: 'fullscreen' },
  args: {
    listId: '01960000-0000-7000-8000-000000000301',
    opened: true,
    onClose: fn(),
  },
} satisfies Meta<typeof PastePatternsModal>

export default meta
type Story = StoryObj<typeof meta>

const pasted = `# Three balls
441 Shower
531 Flash fountain
3 Reverse cascade
51
423 Half shower
423 half shower
54 Broken
633 Box`

/** What the server says of each line of `pasted`, by notation and name. */
const outcomes: Record<string, Omit<PatternLineResult, 'notation' | 'name'>> = {
  '441 Shower': { outcome: 'reused', trickId: trick441.id, trickName: 'Shower' },
  '531 Flash fountain': {
    outcome: 'renamed',
    trickId: '01960000-0000-7000-8000-000000000101',
    trickName: 'Flash fountain',
  },
  '3 ': {
    outcome: 'reused',
    community: true,
    trickId: '01960000-0000-7000-8000-000000000102',
    trickName: 'Cascade',
  },
  '3 Reverse cascade': { outcome: 'created', trickName: 'Reverse cascade' },
  '51 ': { outcome: 'onList', trickId: '01960000-0000-7000-8000-000000000109' },
  '51 Snake': {
    outcome: 'renamedOnList',
    trickId: '01960000-0000-7000-8000-000000000109',
    trickName: 'Snake',
  },
  '423 Half shower': { outcome: 'created', trickName: 'Half shower' },
  '423 half shower': { outcome: 'repeated', trickName: 'Half shower' },
  '54 Broken': {
    outcome: 'invalid',
    error: 'invalid siteswap "54": throws collide at beat 1',
  },
  '633 Box': {
    outcome: 'nameTaken',
    trickId: '01960000-0000-7000-8000-000000000110',
    trickName: 'Box',
    error: 'you already have a trick by that name: "Box"',
  },
}

const answersByLine = http.post('/lists/{id}/siteswaps', async ({ request, response }) => {
  const { patterns, dryRun } = await request.json()
  const lines = (patterns ?? []).map((p): PatternLineResult => {
    const known = outcomes[`${p.notation} ${p.name ?? ''}`] ?? { outcome: 'created' }
    // A dry run has no id for a trick it would create.
    const trickId = known.outcome === 'created' && !dryRun ? trick441.id : known.trickId
    return { notation: p.notation, name: p.name, ...known, trickId }
  })
  const added = lines.filter((l) => ['reused', 'renamed', 'created'].includes(l.outcome)).length
  return response(200).json({ added, reused: [], lines })
})

const dialogOf = async (canvasElement: HTMLElement) =>
  within(
    await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: 'Paste patterns' }),
  )

/** Opened from a list's menu: nothing pasted yet, so Preview waits for a line. */
export const Empty: Story = {
  play: async ({ canvasElement }) => {
    const dialog = await dialogOf(canvasElement)
    await expect(dialog.getByRole('button', { name: 'Preview' })).toBeDisabled()
  },
}

/**
 * Lines checked before anything is saved: each says whether it reuses a
 * trick, names the user's unnamed one, creates one, or is skipped and why.
 */
export const PreviewWithMixedOutcomes: Story = {
  beforeEach: ({ msw }) => {
    msw.use(answersByLine)
  },
  play: async ({ canvasElement, userEvent }) => {
    const dialog = await dialogOf(canvasElement)
    await userEvent.click(dialog.getByRole('textbox', { name: /Patterns/ }))
    await userEvent.paste(pasted)
    await expect(dialog.getByText('8 patterns')).toBeVisible()
    await userEvent.click(dialog.getByRole('button', { name: 'Preview' }))
    await expect(await dialog.findByText('Will add 4 of 8 patterns, skipping 4.')).toBeVisible()
    await expect(dialog.getByText(/already on the list/i)).toBeVisible()
    await expect(dialog.getByText(/repeats an earlier line/i)).toBeVisible()
    await expect(dialog.getByText(/Line 8: not a siteswap/)).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Add 4 patterns' })).toBeEnabled()
  },
}

/** After Add: what each line did, as the server reports it. */
export const Added: Story = {
  beforeEach: ({ msw }) => {
    msw.use(answersByLine)
  },
  play: async ({ canvasElement, userEvent }) => {
    const dialog = await dialogOf(canvasElement)
    await userEvent.click(dialog.getByRole('textbox', { name: /Patterns/ }))
    await userEvent.paste('441 Shower\n3 Reverse cascade')
    await userEvent.click(dialog.getByRole('button', { name: 'Preview' }))
    await userEvent.click(await dialog.findByRole('button', { name: 'Add 2 patterns' }))
    await expect(await dialog.findByText('Added 2 of 2 patterns.')).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Done' })).toBeVisible()
  },
}

/** An unambiguous catalog match is reused under its community name. */
export const ReusesCommunityTrick: Story = {
  beforeEach: ({ msw }) => {
    msw.use(answersByLine)
  },
  play: async ({ canvasElement, userEvent }) => {
    const dialog = await dialogOf(canvasElement)
    await userEvent.click(dialog.getByRole('textbox', { name: /Patterns/ }))
    await userEvent.paste('3')
    await userEvent.click(dialog.getByRole('button', { name: 'Preview' }))
    await expect(await dialog.findByText('Community trick “Cascade”')).toBeVisible()
    await userEvent.click(dialog.getByRole('button', { name: 'Add 1 pattern' }))
    await expect(await dialog.findByText('Added 1 of 1 pattern.')).toBeVisible()
    await expect(dialog.getByText('Community trick “Cascade”')).toBeVisible()
  },
}

/** A pasted name can be saved for a trick that already has a spot on the list. */
export const NamesATrickInPlace: Story = {
  beforeEach: ({ msw }) => {
    msw.use(answersByLine)
  },
  play: async ({ canvasElement, userEvent }) => {
    const dialog = await dialogOf(canvasElement)
    await userEvent.click(dialog.getByRole('textbox', { name: /Patterns/ }))
    await userEvent.paste('51 Snake')
    await userEvent.click(dialog.getByRole('button', { name: 'Preview' }))
    await expect(await dialog.findByText('Will name 1 trick in place.')).toBeVisible()
    await userEvent.click(dialog.getByRole('button', { name: 'Apply changes' }))
    await expect(await dialog.findByText('Named 1 trick in place.')).toBeVisible()
  },
}

/** More lines than one request takes: the field says so and Preview stays off. */
export const TooManyLines: Story = {
  play: async ({ canvasElement, userEvent }) => {
    const dialog = await dialogOf(canvasElement)
    await userEvent.click(dialog.getByRole('textbox', { name: /Patterns/ }))
    await userEvent.paste(Array.from({ length: 2001 }, () => '3').join('\n'))
    await expect(dialog.getByText(/At most 2000 patterns at a time/)).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Preview' })).toBeDisabled()
  },
}

/** The check failed (here, the list is gone): the alert says why, and the text stays to try again. */
export const CheckFails: Story = {
  beforeEach: ({ msw }) => {
    msw.use(
      http.post('/lists/{id}/siteswaps', ({ response }) =>
        response('default').json({ type: 'about:blank', detail: 'not found' }, { status: 404 }),
      ),
    )
  },
  play: async ({ canvasElement, userEvent }) => {
    const dialog = await dialogOf(canvasElement)
    await userEvent.click(dialog.getByRole('textbox', { name: /Patterns/ }))
    await userEvent.paste('441 Shower')
    await userEvent.click(dialog.getByRole('button', { name: 'Preview' }))
    await expect(await dialog.findByText('Could not check the patterns')).toBeVisible()
    await expect(dialog.getByRole('textbox', { name: /Patterns/ })).toHaveValue('441 Shower')
  },
}
