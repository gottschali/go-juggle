import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, within } from 'storybook/test'
import { http, nothingYet, practiceLogs, signedIn } from '../../.storybook/msw-handlers'
import { PracticeLogTable } from './PracticeLogTable'

const meta = {
  component: PracticeLogTable,
  tags: ['ai-generated'],
  args: { page: 1, pageSize: 25, onPageChange: fn(), onPageSizeChange: fn() },
} satisfies Meta<typeof PracticeLogTable>

export default meta
type Story = StoryObj<typeof meta>

/** Every log of the account, newest first, with the tricks' names. */
export const WithLogs: Story = {
  beforeEach: ({ msw }) => {
    msw.use(signedIn)
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await expect(await canvas.findByText('Cascade')).toBeVisible()
    await userEvent.click(canvas.getAllByRole('button', { name: /More actions for/ })[0])
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByRole('menuitem', { name: 'Edit' })).toBeVisible()
  },
}

const manyLogs = Array.from({ length: 51 }, (_, i) => ({
  ...practiceLogs[0],
  id: `01960000-0000-7000-8000-${String(51 - i).padStart(12, '0')}`,
}))
const pagedLogs = http.get('/practice-logs', ({ request, response }) => {
  const params = new URL(request.url).searchParams
  const offset = Number(params.get('offset'))
  return response(200).json(manyLogs.slice(offset, offset + Number(params.get('limit'))))
})
const unavailable = { type: 'about:blank', detail: 'Server unavailable' }

/** No logs yet: where to log practice, and a way to add one from before. */
export const Empty: Story = {
  beforeEach: ({ msw }) => {
    msw.use(...nothingYet)
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await expect(await canvas.findByText(/No logs yet/)).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Add a past log' }))
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByRole('dialog', { name: 'Add a past log' })).toBeVisible()
  },
}

/** More logs than a page holds: the last page, with the pager to go back. */
export const LastPage: Story = {
  args: { page: 3 },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get('/stats/summary', ({ response }) =>
        response(200).json({
          sessionsWithLogs: 12,
          totalAttempts: 340,
          totalLogs: manyLogs.length,
          tricksPracticed: 7,
        }),
      ),
      pagedLogs,
    )
  },
  play: async ({ args, canvas, userEvent }) => {
    await expect(await canvas.findByText('Showing 51–51 of 51')).toBeVisible()
    await expect(canvas.getAllByRole('button', { name: /More actions for/ })).toHaveLength(1)
    await userEvent.click(canvas.getByRole('button', { name: 'Previous page' }))
    await expect(args.onPageChange).toHaveBeenCalledWith(2)
  },
}

/** The count of all logs did not load: the logs show without it, and the next page stays open. */
export const WithoutTheCount: Story = {
  beforeEach: ({ msw }) => {
    msw.use(
      http.get('/stats/summary', ({ response }) =>
        response('default').json(unavailable, { status: 503 }),
      ),
      pagedLogs,
    )
  },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Next page' }))
    await expect(args.onPageChange).toHaveBeenCalledWith(2)
    await expect(canvas.queryByRole('alert')).not.toBeInTheDocument()
    await expect(canvas.queryByText(/Showing/)).not.toBeInTheDocument()
  },
}

/** A page that did not load: the error, with the pager to leave it. */
export const PageFailed: Story = {
  args: { page: 2 },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get('/practice-logs', ({ response }) =>
        response('default').json(unavailable, { status: 503 }),
      ),
    )
  },
  play: async ({ args, canvas, userEvent }) => {
    await expect(await canvas.findByRole('alert')).toBeVisible()
    await userEvent.click(await canvas.findByRole('button', { name: 'Previous page' }))
    await expect(args.onPageChange).toHaveBeenCalledWith(1)
  },
}

/** On a phone the catches per second stand below the time, without a column of their own. */
export const OnAPhone: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  beforeEach: ({ msw }) => {
    msw.use(
      http.get('/practice-logs', ({ response }) =>
        response(200).json([{ ...practiceLogs[0], maxValue: 42, durationSeconds: 15 }]),
      ),
    )
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('2.80/s')).toBeVisible()
  },
}
