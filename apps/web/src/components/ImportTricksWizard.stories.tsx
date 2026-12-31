import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, within } from 'storybook/test'
import {
  endedSession,
  http,
  previewCommunityPracticeImport,
  signedIn,
} from '../../.storybook/msw-handlers'
import { ImportTricksWizard } from './ImportTricksWizard'

const meta = {
  component: ImportTricksWizard,
  tags: ['ai-generated'],
  parameters: { layout: 'fullscreen' },
  args: { opened: true, onClose: fn() },
} satisfies Meta<typeof ImportTricksWizard>

export default meta
type Story = StoryObj<typeof meta>

/** Review a CSV whose Cascade records match the community trick. */
export const CommunityMatch: Story = {
  beforeEach: ({ msw }) => {
    msw.use(signedIn, previewCommunityPracticeImport)
  },
  play: async ({ canvasElement, userEvent }) => {
    const modal = await within(canvasElement.ownerDocument.body).findByRole('dialog')
    const dialog = within(modal)
    const file = new File(
      [
        'Trick,Catches,Date,Video\n3 ball cascade,42,2026-01-01,https://example.com/cascade-record\n',
      ],
      'records.csv',
      { type: 'text/csv' },
    )
    const input = modal.querySelector<HTMLInputElement>('input[type="file"]')
    if (!input) throw new Error('CSV upload input is missing')
    await userEvent.upload(input, file)
    await userEvent.click(dialog.getByRole('button', { name: 'Review' }))
    await expect(await dialog.findByText('Community')).toBeVisible()
    await expect(dialog.getByText('Cascade')).toBeVisible()
    await expect(dialog.getByText(/video in My notes/)).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Import 1 trick' })).toBeEnabled()
  },
}

/** A session a watch recorded: nothing to review, and the way to its unsorted runs. */
export const RecordedSession: Story = {
  parameters: { route: '/apps/tricks' },
  beforeEach: ({ msw }) => {
    msw.use(
      signedIn,
      http.post('/import/open-juggling-log', ({ response }) =>
        response(200).json({ sessionId: endedSession.id, added: 6, skipped: 0, unsorted: 2 }),
      ),
    )
  },
  play: async ({ canvasElement, userEvent }) => {
    const modal = await within(canvasElement.ownerDocument.body).findByRole('dialog')
    const dialog = within(modal)
    const file = new File(['{"version":1}'], 'session.json', { type: 'application/json' })
    const input = modal.querySelector<HTMLInputElement>('input[type="file"]')
    if (!input) throw new Error('upload input is missing')
    await userEvent.upload(input, file)
    await userEvent.click(dialog.getByRole('button', { name: 'Import' }))
    await expect(await dialog.findByText('Added 6 runs. 2 still need a trick.')).toBeInTheDocument()
    await expect(dialog.getByRole('link', { name: 'Open the session' })).toBeInTheDocument()
  },
}
