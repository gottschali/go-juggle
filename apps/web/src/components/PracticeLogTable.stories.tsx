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
    const logs = Array.from({ length: 51 }, (_, i) => ({
      ...practiceLogs[0],
      id: `01960000-0000-7000-8000-${String(51 - i).padStart(12, '0')}`,
    }))
    msw.use(
      http.get('/stats/summary', ({ response }) =>
        response(200).json({
          sessionsWithLogs: 12,
          totalAttempts: 340,
          totalLogs: logs.length,
          tricksPracticed: 7,
        }),
      ),
      http.get('/practice-logs', ({ request, response }) => {
        const params = new URL(request.url).searchParams
        const offset = Number(params.get('offset'))
        return response(200).json(logs.slice(offset, offset + Number(params.get('limit'))))
      }),
    )
  },
  play: async ({ args, canvas, userEvent }) => {
    await expect(await canvas.findByText('Showing 51–51 of 51')).toBeVisible()
    await expect(canvas.getAllByRole('button', { name: /More actions for/ })).toHaveLength(1)
    await userEvent.click(canvas.getByRole('button', { name: 'Previous page' }))
    await expect(args.onPageChange).toHaveBeenCalledWith(2)
  },
}
