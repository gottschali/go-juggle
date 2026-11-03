import { Button, Group, PasswordInput, Radio, Stack, Text, TextInput } from '@mantine/core'
import { isEmail, useForm } from '@mantine/form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { mergeGuest } from '../api/auth'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { practiceOutbox } from '../lib/outbox/instance'
import { clearPersistedQueries } from '../lib/persistedQueries'
import { ErrorAlert } from './ErrorAlert'

/**
 * Where a guest with an account already logs in: by default what the guest
 * made moves to the account (a trick both have becomes one, the account's
 * settings stay), or it can be dropped. The alternative to `UpgradeForm`,
 * which makes a new account of the guest instead.
 */
export function MergeGuestForm({ onDone }: { onDone?: () => void }) {
  const queryClient = useQueryClient()
  const guest = useCurrentUser().data
  const form = useForm({
    mode: 'uncontrolled',
    initialValues: { email: '', password: '', keep: 'keep' },
    validate: {
      email: isEmail('Enter an email address'),
      password: (value) => (value ? null : 'Enter a password'),
    },
  })
  const mutation = useMutation({
    mutationFn: ({ email, password, keep }: typeof form.values) =>
      mergeGuest({ email, password, keep: keep === 'keep' }),
    onSuccess: async (account, values) => {
      try {
        // What waits in the outbox follows the practice, or goes with it.
        if (guest) {
          if (values.keep === 'keep') await practiceOutbox.reassignUser(guest.id, account.id)
          else await practiceOutbox.discardUser(guest.id)
        }
      } finally {
        // The guest is gone either way: what was read for it must go too.
        await clearPersistedQueries(queryClient)
      }
      onDone?.()
    },
    meta: { showsError: true },
  })

  return (
    <form onSubmit={form.onSubmit((values) => mutation.mutate(values))}>
      <Stack gap="xs" maw={360}>
        <Text size="sm">Log in to your account on this device.</Text>
        <TextInput
          label="Email"
          type="email"
          autoComplete="email"
          withAsterisk
          key={form.key('email')}
          {...form.getInputProps('email')}
        />
        <PasswordInput
          label="Password"
          autoComplete="current-password"
          withAsterisk
          key={form.key('password')}
          {...form.getInputProps('password')}
        />
        <Radio.Group
          label="What you practised as a guest"
          key={form.key('keep')}
          {...form.getInputProps('keep')}
        >
          <Stack gap={4} mt={4}>
            <Radio value="keep" label="Add it to this account" />
            <Radio value="drop" label="Discard it" />
          </Stack>
        </Radio.Group>
        <Group>
          <Button type="submit" loading={mutation.isPending}>
            Log in
          </Button>
        </Group>
        <ErrorAlert error={mutation.error} title="Login failed" />
      </Stack>
    </form>
  )
}
