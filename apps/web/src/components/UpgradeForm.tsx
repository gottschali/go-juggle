import { Button, Checkbox, Group, PasswordInput, Stack, Text, TextInput } from '@mantine/core'
import { isEmail, useForm } from '@mantine/form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { authQueries, upgradeGuest, USERNAME_PATTERN } from '../api/auth'
import { ErrorAlert } from './ErrorAlert'

/**
 * Turns a guest into an account: an email, a username and a password on the
 * same user, so everything made as a guest stays. Shown where a guest is told
 * their data is only in this browser.
 */
export function UpgradeForm({ onDone }: { onDone?: () => void }) {
  const queryClient = useQueryClient()
  const form = useForm({
    mode: 'uncontrolled',
    initialValues: { email: '', username: '', password: '', newsEmails: false },
    validate: {
      email: isEmail('Enter an email address'),
      username: (value) => (USERNAME_PATTERN.test(value) ? null : 'Not a valid username'),
      password: (value) =>
        value.length < 8 || value.length > 72 ? 'Use 8 to 72 characters' : null,
    },
    validateInputOnBlur: ['username'],
  })
  const mutation = useMutation({
    mutationFn: upgradeGuest,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: authQueries.all() })
      onDone?.()
    },
    meta: { showsError: true },
  })

  return (
    <form onSubmit={form.onSubmit((values) => mutation.mutate(values))}>
      <Stack gap="xs" maw={360}>
        <Text size="sm">
          Add an email and a password to keep your practice and use it on other devices. Nothing you
          logged moves or is lost.
        </Text>
        <TextInput
          label="Email"
          type="email"
          autoComplete="email"
          withAsterisk
          key={form.key('email')}
          {...form.getInputProps('email')}
        />
        <TextInput
          label="Username"
          description="4 to 20 letters, digits, dots, dashes, or underscores. Shown to others instead of your email."
          autoComplete="username"
          withAsterisk
          key={form.key('username')}
          {...form.getInputProps('username')}
        />
        <PasswordInput
          label="Password"
          description="8 to 72 characters"
          autoComplete="new-password"
          withAsterisk
          key={form.key('password')}
          {...form.getInputProps('password')}
        />
        <Checkbox
          label="Email me about news"
          description="Now and then, about new features. Your address is never shared with third parties."
          key={form.key('newsEmails')}
          {...form.getInputProps('newsEmails', { type: 'checkbox' })}
        />
        <Group>
          <Button type="submit" loading={mutation.isPending}>
            Keep my practice
          </Button>
        </Group>
        <ErrorAlert error={mutation.error} title="Could not create the account" />
      </Stack>
    </form>
  )
}
