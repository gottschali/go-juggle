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
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { errorMessage, login, register, USERNAME_PATTERN } from '../api/auth'
import { dangerColor } from '../colors'
import { helpHref } from '../lib/routes'
import { invalidateSession } from '../lib/invalidate'

type Mode = 'login' | 'register'

/**
 * Email/password login, with a switch to create an account. In development,
 * `make seed` creates dev@example.com / devpassword123.
 */
export function LoginForm() {
  const queryClient = useQueryClient()
  const [mode, setMode] = useState<Mode>('login')
  const [email, setEmail] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [newsEmails, setNewsEmails] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const mutation = useMutation({
    mutationFn: () =>
      mode === 'login'
        ? login(email, password)
        : register({ email, username, password, newsEmails }),
    onSuccess: () => {
      setError(null)
      invalidateSession(queryClient)
    },
    onError: async (err) => setError(await errorMessage(err)),
  })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    mutation.mutate()
  }

  return (
    <form onSubmit={submit}>
      <Stack gap="xs" maw={360}>
        <SegmentedControl
          size="xs"
          value={mode}
          onChange={(v) => {
            setMode(v as Mode)
            setError(null)
          }}
          data={[
            { value: 'login', label: 'Log in' },
            { value: 'register', label: 'Create account' },
          ]}
        />
        <Text size="xs" c="dimmed">
          The siteswap tools need no account.{' '}
          <Anchor component={Link} to={helpHref('account')} size="xs" inherit>
            What an account is for
          </Anchor>
        </Text>
        <TextInput
          label="Email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.currentTarget.value)}
          required
        />
        {mode === 'register' ? (
          <TextInput
            label="Username"
            description="4 to 20 letters, digits, dots, dashes, or underscores. Shown to others instead of your email."
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.currentTarget.value)}
            error={
              username && !USERNAME_PATTERN.test(username) ? 'Not a valid username' : undefined
            }
            required
          />
        ) : null}
        <PasswordInput
          label="Password"
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          description={mode === 'register' ? '8 to 72 characters' : undefined}
          value={password}
          onChange={(e) => setPassword(e.currentTarget.value)}
          required
        />
        {mode === 'register' ? (
          <Checkbox
            label="Email me about news"
            description="Now and then, about new features. Your address is never shared with third parties."
            checked={newsEmails}
            onChange={(e) => setNewsEmails(e.currentTarget.checked)}
          />
        ) : null}
        <Group>
          <Button
            type="submit"
            loading={mutation.isPending}
            disabled={
              !email.trim() ||
              !password ||
              (mode === 'register' && !USERNAME_PATTERN.test(username))
            }
          >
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
