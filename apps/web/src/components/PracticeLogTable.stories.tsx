import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'
import { http, nothingYet, practiceLogs, signedIn } from '../../.storybook/msw-handlers'
import { PracticeLogTable } from './PracticeLogTable'

const meta = {
  component: PracticeLogTable,
  tags: ['ai-generated'],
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

/** Open the next page when several practice logs have the same timestamp. */
export const OlderLogs: Story = {
  beforeEach: ({ msw }) => {
    const logs = Array.from({ length: 101 }, (_, i) => ({
      ...practiceLogs[0],
      id: `01960000-0000-7000-8000-${String(101 - i).padStart(12, '0')}`,
    }))
    msw.use(
      http.get('/practice-logs', ({ request, response }) => {
        const params = new URL(request.url).searchParams
        const before = params.get('before')
        const beforeId = params.get('beforeId')
        return response(200).json(
          before
            ? logs.filter((log) => beforeId && log.performedAt === before && log.id < beforeId)
            : logs,
        )
      }),
    )
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Show older logs' }))
    await expect(await canvas.findByRole('button', { name: 'Show newer logs' })).toBeVisible()
    await expect(canvas.getAllByRole('button', { name: /More actions for/ })).toHaveLength(1)
  },
}
