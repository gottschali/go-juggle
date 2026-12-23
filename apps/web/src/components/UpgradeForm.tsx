import { Button, Checkbox, Group, PasswordInput, Stack, Text, TextInput } from '@mantine/core'
import { isEmail, useForm } from '@mantine/form'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { authQueries, signUpWithPasskey, upgradeGuest, USERNAME_PATTERN } from '../api/auth'
import { PasskeyCancelled, passkeysSupported } from '../lib/passkeys'
import { PasskeyIcon } from '../icons'
import { ErrorAlert } from './ErrorAlert'
import { SignInMethodSwitch } from './LoginForm'
import { useTranslation } from 'react-i18next'

/**
 * Turns a guest into an account: an email, a username and a passkey (or a
 * password) on the same user, so everything made as a guest stays. Shown
 * where a guest is told their data is only in this browser.
 */
export function UpgradeForm({ onDone }: { onDone?: () => void }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const withPasskeys = passkeysSupported()
  const form = useForm({
    mode: 'uncontrolled',
    initialValues: {
      method: withPasskeys ? ('passkey' as const) : ('password' as const),
      email: '',
      username: '',
      password: '',
      newsEmails: false,
    },
    validate: {
      email: isEmail(t('account.enterEmailAddress')),
      username: (value) => (USERNAME_PATTERN.test(value) ? null : t('account.notValidUsername')),
      password: (value, values) =>
        values.method === 'password' && (value.length < 8 || value.length > 72)
          ? t('account.passwordLength')
          : null,
    },
    validateInputOnBlur: ['username'],
  })
  const method = form.useWatchValue('method')
  const mutation = useMutation({
    mutationFn: async ({ method, password, ...account }: typeof form.values) => {
      if (method === 'password') return upgradeGuest({ ...account, password })
      try {
        return await signUpWithPasskey(account)
      } catch (err) {
        if (err instanceof PasskeyCancelled) return null
        throw err
      }
    },
    onSuccess: async (user) => {
      if (!user) return
      await queryClient.invalidateQueries({ queryKey: authQueries.all() })
      onDone?.()
    },
    meta: { showsError: true },
  })

  return (
    <form onSubmit={form.onSubmit((values) => mutation.mutate(values))}>
      <Stack gap="xs" maw={360}>
        <Text size="sm">{t('account.addEmailPassword')}</Text>
        <TextInput
          label={t('common.email')}
          type="email"
          autoComplete="email"
          withAsterisk
          key={form.key('email')}
          {...form.getInputProps('email')}
        />
        <TextInput
          label={t('account.username')}
          description={t('account.420Letters')}
          autoComplete="username"
          withAsterisk
          key={form.key('username')}
          {...form.getInputProps('username')}
        />
        {method === 'password' ? (
          <PasswordInput
            label={t('account.password')}
            description={t('account.passwordLength')}
            autoComplete="new-password"
            withAsterisk
            key={form.key('password')}
            {...form.getInputProps('password')}
          />
        ) : null}
        <Checkbox
          label={t('common.emailNews')}
          description={t('common.nowNewFeatures')}
          key={form.key('newsEmails')}
          {...form.getInputProps('newsEmails', { type: 'checkbox' })}
        />
        <Group>
          <Button
            type="submit"
            loading={mutation.isPending}
            leftSection={method === 'passkey' ? <PasskeyIcon size={16} aria-hidden /> : undefined}
          >
            {method === 'passkey' ? t('account.passkeys.keepPractice') : t('account.keepPractice')}
          </Button>
          {withPasskeys ? (
            <SignInMethodSwitch
              method={method}
              onChange={(next) => {
                form.setFieldValue('method', next)
                mutation.reset()
              }}
            />
          ) : null}
        </Group>
        <ErrorAlert error={mutation.error} title={t('account.createAccountFailed')} />
      </Stack>
    </form>
  )
}
