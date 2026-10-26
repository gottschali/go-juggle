import type { Meta, StoryObj } from '@storybook/react-vite'
import { http } from 'msw'
import { expect, waitFor, within } from 'storybook/test'
import { routines } from '../../.storybook/msw-handlers'
import { StampTemplateButton } from './StampTemplateButton'

const meta = {
  component: StampTemplateButton,
  tags: ['ai-generated'],
  args: { templateId: routines[0].id },
} satisfies Meta<typeof StampTemplateButton>

export default meta
type Story = StoryObj<typeof meta>

/** Running a routine: it becomes a plan for today unless another day is picked. */
export const PlanForToday: Story = {
  play: async ({ canvas, canvasElement, userEvent, msw }) => {
    let scheduledFor: string | undefined
    msw.use(
      http.post('/api/v1/practice-templates/:id/plan', async ({ request }) => {
        scheduledFor = ((await request.clone().json()) as { scheduledFor?: string }).scheduledFor
      }),
    )
    await userEvent.click(canvas.getByRole('button', { name: 'Plan it' }))
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(await body.findByRole('button', { name: 'Make the plan' }))
    await waitFor(() => expect(scheduledFor).toBe(new Date().toLocaleDateString('sv')))
  },
}

/** Picking another day in the calendar: here the first of next month. */
export const PlanForAnotherDay: Story = {
  play: async ({ canvas, canvasElement, userEvent, msw }) => {
    let scheduledFor: string | undefined
    msw.use(
      http.post('/api/v1/practice-templates/:id/plan', async ({ request }) => {
        scheduledFor = ((await request.clone().json()) as { scheduledFor?: string }).scheduledFor
      }),
    )
    const now = new Date()
    const first = new Date(now.getFullYear(), now.getMonth() + 1, 1)
    await userEvent.click(canvas.getByRole('button', { name: 'Plan it' }))
    const body = within(canvasElement.ownerDocument.body)
    await userEvent.click(await body.findByRole('button', { name: 'Next month' }))
    const dayName = first.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })
    await userEvent.click(body.getByRole('button', { name: dayName }))
    await userEvent.click(body.getByRole('button', { name: 'Make the plan' }))
    await waitFor(() => expect(scheduledFor).toBe(first.toLocaleDateString('sv')))
  },
}

/** Quieter, on a routine's own page next to its other actions. */
export const Subtle: Story = { args: { variant: 'subtle' } }
