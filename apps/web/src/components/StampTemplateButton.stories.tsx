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

/** Running a routine: it becomes a plan for the picked day (today by default). */
export const PlanForADay: Story = {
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

/** Quieter, on a routine's own page next to its other actions. */
export const Subtle: Story = { args: { variant: 'subtle' } }
