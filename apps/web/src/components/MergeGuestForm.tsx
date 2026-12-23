import { Button, Divider, Group, PasswordInput, Radio, Stack, Text, TextInput } from '@mantine/core'
import { isEmail, useForm } from '@mantine/form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { mergeGuest, mergeGuestWithPasskey } from '../api/auth'
import type { User } from '../api/types'
import { passkeysSupported } from '../lib/passkeys'
import { usePasskeyLogin } from '../hooks/usePasskeyLogin'
import { PasskeyIcon } from '../icons'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { clearClips, moveGuestClips } from '../lib/localClips'
import { practiceOutbox } from '../lib/outbox/instance'
import { clearPersistedQueries } from '../lib/persistedQueries'
import { ErrorAlert } from './ErrorAlert'
import { useTranslation } from 'react-i18next'

/**
 * Where a guest with an account already logs in: by default what the guest
 * made moves to the account (a trick both have becomes one, the account's
 * settings stay), or it can be dropped. The alternative to `UpgradeForm`,
 * which makes a new account of the guest instead.
 */
export function MergeGuestForm({ onDone }: { onDone?: () => void }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const guest = useCurrentUser().data
  const form = useForm({
    mode: 'uncontrolled',
    initialValues: { email: '', password: '', keep: 'keep' },
    validate: {
      email: isEmail(t('account.enterEmailAddress')),
      password: (value) => (value ? null : t('account.enterPassword')),
    },
  })
  // After the log in, by password or passkey.
  const merged = async (account: User, keep: boolean) => {
    try {
      // What waits in the outbox follows the practice, or goes with it.
      if (guest) {
        if (keep) {
          await practiceOutbox.reassignUser(guest.id, account.id)
          await moveGuestClips(guest.id, account.id)
        } else {
          await practiceOutbox.discardUser(guest.id)
          await clearClips(guest.id)
        }
      }
    } finally {
      // The guest is gone either way: what was read for it must go too.
      await clearPersistedQueries(queryClient)
    }
    onDone?.()
  }
  const mutation = useMutation({
    mutationFn: ({ email, password, keep }: typeof form.values) =>
      mergeGuest({ email, password, keep: keep === 'keep' }),
    onSuccess: (account, values) => merged(account, values.keep === 'keep'),
    meta: { showsError: true },
  })
  const keep = () => form.getValues().keep === 'keep'
  const passkeyLogin = usePasskeyLogin({
    login: () => mergeGuestWithPasskey(keep()),
    onSuccess: (account) => merged(account, keep()),
  })

  return (
    <form onSubmit={form.onSubmit((values) => mutation.mutate(values))}>
      <Stack gap="xs" maw={360}>
        <Text size="sm">{t('account.logAccountDevice')}</Text>
        <Radio.Group
          label={t('account.whatPractisedGuest')}
          key={form.key('keep')}
          {...form.getInputProps('keep')}
        >
          <Stack gap={4} mt={4}>
            <Radio value="keep" label={t('account.addAccount')} />
            <Radio value="drop" label={t('account.discard')} />
          </Stack>
        </Radio.Group>
        {passkeysSupported() ? (
          <>
            <Button
              leftSection={<PasskeyIcon size={16} aria-hidden />}
              loading={passkeyLogin.isPending}
              onClick={passkeyLogin.start}
            >
              {t('account.passkeys.logIn')}
            </Button>
            <Divider label={t('account.passkeys.orPassword')} labelPosition="center" />
          </>
        ) : null}
        <TextInput
          label={t('common.email')}
          type="email"
          autoComplete="email"
          withAsterisk
          key={form.key('email')}
          {...form.getInputProps('email')}
        />
        <PasswordInput
          label={t('account.password')}
          autoComplete="current-password"
          withAsterisk
          key={form.key('password')}
          {...form.getInputProps('password')}
        />
        <Group>
          <Button
            type="submit"
            loading={mutation.isPending}
            variant={passkeysSupported() ? 'default' : 'filled'}
          >
            {t('common.logIn')}
          </Button>
        </Group>
        <ErrorAlert error={mutation.error ?? passkeyLogin.error} title={t('account.loginFailed')} />
      </Stack>
    </form>
  )
}
