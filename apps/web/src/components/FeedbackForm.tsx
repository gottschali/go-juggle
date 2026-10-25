import { Alert, Button, Group, Stack, Text, TextInput, Textarea, Title } from '@mantine/core'
import { isEmail, useForm } from '@mantine/form'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import { errorMessage } from '../api/auth'
import { sendFeedback } from '../api/feedback'
import { achievedColor, dangerColor } from '../colors'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { uuidv7 } from '../lib/uuid'

const MAX_MESSAGE = 5000

/**
 * A message to the people who make Go Juggle: an idea, a bug, a thank-you.
 * It lands on the admin page, with the page it was sent from. Signed in,
 * the account is attached; signed out, an address to answer at is optional.
 * For a crash with its details, the error pages have ErrorReport instead.
 */
export function FeedbackForm() {
  const { pathname } = useLocation()
  const signedIn = Boolean(useCurrentUser().data)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const form = useForm({
    mode: 'uncontrolled',
    initialValues: { message: '', email: '' },
    validate: {
      message: (value) =>
        !value.trim()
          ? 'Write a message'
          : value.length > MAX_MESSAGE
            ? `At most ${MAX_MESSAGE} characters`
            : null,
      email: (value) => (signedIn || !value.trim() ? null : isEmail('Not an email address')(value)),
    },
  })

  const mutation = useMutation({
    mutationFn: ({ message, email }: typeof form.values) =>
      sendFeedback({
        id: uuidv7(),
        message,
        email: !signedIn && email.trim() ? email : undefined,
        page: pathname,
      }),
    onSuccess: () => {
      setError(null)
      setSent(true)
      form.reset()
    },
    onError: async (err) => setError(await errorMessage(err)),
  })

  if (sent) {
    return (
      <Alert color={achievedColor} title="Thanks, it's on its way">
        <Stack gap="xs" align="flex-start">
          <Text size="sm">We read every message.</Text>
          <Button variant="subtle" size="compact-sm" onClick={() => setSent(false)}>
            Send another
          </Button>
        </Stack>
      </Alert>
    )
  }

  return (
    <form onSubmit={form.onSubmit((values) => mutation.mutate(values))}>
      <Stack gap="xs">
        <Textarea
          label="Your feedback"
          placeholder="An idea, something that didn't work, a pattern we should know..."
          autosize
          minRows={3}
          maxRows={10}
          withAsterisk
          key={form.key('message')}
          {...form.getInputProps('message')}
        />
        {signedIn ? (
          <Text size="xs" c="dimmed">
            Sent with your account, so we can answer you.
          </Text>
        ) : (
          <TextInput
            label="Your email"
            description="Optional, if you'd like an answer."
            type="email"
            autoComplete="email"
            key={form.key('email')}
            {...form.getInputProps('email')}
          />
        )}
        <Group>
          <Button type="submit" loading={mutation.isPending}>
            Send feedback
          </Button>
        </Group>
        {error ? (
          <Alert color={dangerColor} title="Not sent">
            {error}
          </Alert>
        ) : null}
      </Stack>
    </form>
  )
}

/**
 * FeedbackForm under its own heading, at the end of a page (about, the
 * help index); `#feedback` links straight to it.
 */
export function FeedbackSection() {
  return (
    <Stack gap="xs" id="feedback" mt="xl">
      <Title order={2}>Send feedback</Title>
      <Text c="dimmed" size="sm">
        Something missing, broken, or just nice? Tell us here.
      </Text>
      <FeedbackForm />
    </Stack>
  )
}
