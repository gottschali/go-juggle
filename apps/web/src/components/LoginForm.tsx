import {
  Alert,
  Anchor,
  Button,
  Checkbox,
  Group,
  PasswordInput,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
} from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { isEmail, useForm } from '@mantine/form'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { errorMessage, login, register, USERNAME_PATTERN } from '../api/auth'
import { dangerColor } from '../colors'
import { helpHref } from '../lib/routes'
import { invalidateSession } from '../lib/invalidate'
import { HelpPreview } from './HelpPreview'

export type LoginMode = 'login' | 'register'

/**
 * Email/password login, with a switch to create an account. In development,
 * `go run ./cmd/devdb seed` creates dev@example.com / devpassword123.
 */
export function LoginForm({ initialMode = 'login' }: { initialMode?: LoginMode }) {
  const queryClient = useQueryClient()
  const [error, setError] = useState<string | null>(null)
  const form = useForm({
    mode: 'uncontrolled',
    initialValues: {
      mode: initialMode,
      email: '',
      username: '',
      password: '',
      newsEmails: false,
    },
    validate: {
      email: isEmail('Enter an email address'),
      username: (value, values) =>
        values.mode === 'register' && !USERNAME_PATTERN.test(value) ? 'Not a valid username' : null,
      password: (value, values) =>
        !value
          ? 'Enter a password'
          : values.mode === 'register' && (value.length < 8 || value.length > 72)
            ? 'Use 8 to 72 characters'
            : null,
    },
    validateInputOnBlur: ['username'],
  })
  const mode = form.useWatchValue('mode')

  const mutation = useMutation({
    mutationFn: ({ mode, email, username, password, newsEmails }: typeof form.values) =>
      mode === 'login'
        ? login(email, password)
        : register({ email, username, password, newsEmails }),
    onSuccess: () => {
      setError(null)
      invalidateSession(queryClient)
    },
    onError: async (err) => setError(await errorMessage(err)),
  })

  return (
    <form onSubmit={form.onSubmit((values) => mutation.mutate(values))}>
      <Stack gap="xs" maw={360}>
        <SegmentedControl
          size="xs"
          key={form.key('mode')}
          {...form.getInputProps('mode', { withError: false })}
          onChange={(v) => {
            form.setFieldValue('mode', v as LoginMode)
            form.clearErrors()
            setError(null)
          }}
          data={[
            { value: 'login', label: 'Log in' },
            { value: 'register', label: 'Create account' },
          ]}
        />
        <Text size="xs" c="dimmed">
          The siteswap tools need no account.{' '}
          <HelpPreview topic="account">
            <Anchor component={Link} to={helpHref('account')} size="xs" inherit>
              What an account is for
            </Anchor>
          </HelpPreview>
        </Text>
        <TextInput
          label="Email"
          type="email"
          autoComplete="email"
          withAsterisk
          key={form.key('email')}
          {...form.getInputProps('email')}
        />
        {mode === 'register' ? (
          <TextInput
            label="Username"
            description="4 to 20 letters, digits, dots, dashes, or underscores. Shown to others instead of your email."
            autoComplete="username"
            withAsterisk
            key={form.key('username')}
            {...form.getInputProps('username')}
          />
        ) : null}
        <PasswordInput
          label="Password"
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          description={mode === 'register' ? '8 to 72 characters' : undefined}
          withAsterisk
          key={form.key('password')}
          {...form.getInputProps('password')}
        />
        {mode === 'register' ? (
          <Checkbox
            label="Email me about news"
            description="Now and then, about new features. Your address is never shared with third parties."
            key={form.key('newsEmails')}
            {...form.getInputProps('newsEmails', { type: 'checkbox' })}
          />
        ) : null}
        <Group>
          <Button type="submit" loading={mutation.isPending}>
            {mode === 'login' ? 'Log in' : 'Create account'}
          </Button>
        </Group>
        {error ? (
          <Alert
            color={dangerColor}
            title={mode === 'login' ? 'Login failed' : 'Could not create account'}
          >
            {error}
          </Alert>
        ) : null}
        <Text size="xs" c="dimmed">
          Your tricks, lists, and practice logs are stored on the server under this account.
        </Text>
      </Stack>
    </form>
  )
}
