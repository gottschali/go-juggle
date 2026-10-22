import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { LoginForm } from './LoginForm'

const meta = {
  component: LoginForm,
  tags: ['ai-generated'],
} satisfies Meta<typeof LoginForm>

export default meta
type Story = StoryObj<typeof meta>

/** Logging in, where an account is needed: a wrong password is said so. */
export const LogIn: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('textbox', { name: /Email/ }), 'someone@example.com')
    await userEvent.type(canvas.getByLabelText(/Password/), 'not-the-password')
    await userEvent.click(canvas.getByRole('button', { name: 'Log in' }))
    await expect(await canvas.findByText('Login failed')).toBeVisible()
  },
}

/** Creating an account: a username too, and the choice of news emails. */
export const CreateAccount: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByText('Create account'))
    await expect(await canvas.findByRole('textbox', { name: /Username/ })).toBeVisible()
  },
}
