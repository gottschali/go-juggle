import { Alert, Button, Group, Stack, Text, TextInput } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { devLogin } from '../api/auth'

/**
 * Deliberately rough: this exists to unblock testing the trick library
 * against a real session, not as a preview of the eventual auth UI. Only
 * rendered when the backend has DEV_LOGIN_ENABLED set.
 */
export function DevLoginForm() {
  const [email, setEmail] = useState('')
  const queryClient = useQueryClient()

  const mutation = useMutation({
    mutationFn: () => devLogin(email),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['me'] })
    },
  })

  return (
    <Stack gap="xs" maw={360}>
      <Text size="sm" c="dimmed">
        Dev login: enter any email to create or sign back into that user. No password,
        this only works because the server has dev login enabled.
      </Text>
      <Group gap="xs" wrap="nowrap">
        <TextInput
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.currentTarget.value)}
          flex={1}
        />
        <Button
          onClick={() => mutation.mutate()}
          disabled={!email.trim()}
          loading={mutation.isPending}
        >
          Log in
        </Button>
      </Group>
      {mutation.isError ? (
        <Alert color="red" title="Login failed">
          {(mutation.error as Error).message}
        </Alert>
      ) : null}
    </Stack>
  )
}
