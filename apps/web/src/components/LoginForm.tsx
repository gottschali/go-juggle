import {
  Anchor,
  Button,
  Checkbox,
  Divider,
  Group,
  PasswordInput,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
} from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { isEmail, useForm } from '@mantine/form'
import { Link } from 'react-router-dom'
import { ErrorAlert } from './ErrorAlert'
import { login, loginWithPasskey, register, signUpWithPasskey, USERNAME_PATTERN } from '../api/auth'
import { helpHref } from '../lib/routes'
import { invalidateSession } from '../lib/invalidate'
import { PasskeyCancelled, passkeysSupported } from '../lib/passkeys'
import { usePasskeyLogin } from '../hooks/usePasskeyLogin'
import { PasskeyIcon } from '../icons'
import { HelpPreview } from './HelpPreview'
import { useTranslation } from 'react-i18next'

export type LoginMode = 'login' | 'register'

/**
 * Logging in, or creating an account, with a passkey by default and a
 * password as the alternative. In development, `go run ./cmd/devdb seed`
 * creates dev@example.com / devpassword123.
 */
export function LoginForm({ initialMode = 'login' }: { initialMode?: LoginMode }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const withPasskeys = passkeysSupported()
  const form = useForm({
    mode: 'uncontrolled',
    initialValues: {
      mode: initialMode,
      // How a new account signs in.
      method: withPasskeys ? ('passkey' as const) : ('password' as const),
      email: '',
      username: '',
      password: '',
      newsEmails: false,
    },
    validate: {
      email: isEmail(t('account.enterEmailAddress')),
      username: (value, values) =>
        values.mode === 'register' && !USERNAME_PATTERN.test(value)
          ? t('account.notValidUsername')
          : null,
      password: (value, values) =>
        values.mode === 'register' && values.method === 'passkey'
          ? null
          : !value
            ? t('account.enterPassword')
            : values.mode === 'register' && (value.length < 8 || value.length > 72)
              ? t('account.passwordLength')
              : null,
    },
    validateInputOnBlur: ['username'],
  })
  const mode = form.useWatchValue('mode')
  const method = form.useWatchValue('method')
  const withPassword = mode === 'login' || method === 'password'

  const mutation = useMutation({
    mutationFn: async ({
      mode,
      method,
      email,
      username,
      password,
      newsEmails,
    }: typeof form.values) => {
      if (mode === 'login') return login(email, password)
      if (method === 'password') return register({ email, username, password, newsEmails })
      try {
        return await signUpWithPasskey({ email, username, newsEmails })
      } catch (err) {
        if (err instanceof PasskeyCancelled) return null
        throw err
      }
    },
    onSuccess: (user) => {
      if (user) invalidateSession(queryClient)
    },
    meta: { showsError: true },
  })
  const passkeyLogin = usePasskeyLogin({
    login: loginWithPasskey,
    onSuccess: () => invalidateSession(queryClient),
    autofill: withPasskeys && mode === 'login',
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
            mutation.reset()
            passkeyLogin.reset()
          }}
          data={[
            { value: 'login', label: t('common.logIn') },
            { value: 'register', label: t('account.createAccount') },
          ]}
        />
        <Text size="xs" c="dimmed">
          {t('account.siteswapToolsNeed')}{' '}
          <HelpPreview topic="account">
            <Anchor component={Link} to={helpHref('account')} size="xs" inherit>
              {t('account.whatAccount')}
            </Anchor>
          </HelpPreview>
        </Text>
        {mode === 'login' && withPasskeys ? (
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
          // webauthn: the autofill offers passkeys here too.
          autoComplete={mode === 'login' ? 'username webauthn' : 'email'}
          withAsterisk
          key={form.key('email')}
          {...form.getInputProps('email')}
        />
        {mode === 'register' ? (
          <TextInput
            label={t('account.username')}
            description={t('account.420Letters')}
            autoComplete="username"
            withAsterisk
            key={form.key('username')}
            {...form.getInputProps('username')}
          />
        ) : null}
        {withPassword ? (
          <PasswordInput
            label={t('account.password')}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            description={mode === 'register' ? t('account.passwordLength') : undefined}
            withAsterisk
            key={form.key('password')}
            {...form.getInputProps('password')}
          />
        ) : null}
        {mode === 'register' ? (
          <Checkbox
            label={t('common.emailNews')}
            description={t('common.nowNewFeatures')}
            key={form.key('newsEmails')}
            {...form.getInputProps('newsEmails', { type: 'checkbox' })}
          />
        ) : null}
        <Group>
          <Button
            type="submit"
            loading={mutation.isPending}
            variant={mode === 'login' && withPasskeys ? 'default' : 'filled'}
            leftSection={withPassword ? undefined : <PasskeyIcon size={16} aria-hidden />}
          >
            {mode === 'login'
              ? t('common.logIn')
              : withPassword
                ? t('account.createAccount')
                : t('account.passkeys.createAccount')}
          </Button>
          {mode === 'register' && withPasskeys ? (
            <SignInMethodSwitch
              method={method}
              onChange={(next) => {
                form.setFieldValue('method', next)
                mutation.reset()
              }}
            />
          ) : null}
        </Group>
        <ErrorAlert
          error={mutation.error ?? passkeyLogin.error}
          title={mode === 'login' ? t('account.loginFailed') : t('account.createAccountFailed')}
        />
        <Text size="xs" c="dimmed">
          {t('account.tricksListsPractice')}
        </Text>
      </Stack>
    </form>
  )
}

/** Switches a new account between a passkey and a password. */
export function SignInMethodSwitch({
  method,
  onChange,
}: {
  method: 'passkey' | 'password'
  onChange: (method: 'passkey' | 'password') => void
}) {
  const { t } = useTranslation()
  return (
    <Anchor
      component="button"
      type="button"
      size="sm"
      onClick={() => onChange(method === 'passkey' ? 'password' : 'passkey')}
    >
      {method === 'passkey' ? t('account.passkeys.usePassword') : t('account.passkeys.usePasskey')}
    </Anchor>
  )
}
