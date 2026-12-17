import {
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
import { Link } from 'react-router-dom'
import { ErrorAlert } from './ErrorAlert'
import { login, register, USERNAME_PATTERN } from '../api/auth'
import { helpHref } from '../lib/routes'
import { invalidateSession } from '../lib/invalidate'
import { HelpPreview } from './HelpPreview'
import { useTranslation } from 'react-i18next'

export type LoginMode = 'login' | 'register'

/**
 * Email/password login, with a switch to create an account. In development,
 * `go run ./cmd/devdb seed` creates dev@example.com / devpassword123.
 */
export function LoginForm({ initialMode = 'login' }: { initialMode?: LoginMode }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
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
      email: isEmail(t('account.enterEmailAddress')),
      username: (value, values) =>
        values.mode === 'register' && !USERNAME_PATTERN.test(value)
          ? t('account.notValidUsername')
          : null,
      password: (value, values) =>
        !value
          ? t('account.enterPassword')
          : values.mode === 'register' && (value.length < 8 || value.length > 72)
            ? t('account.passwordLength')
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
      invalidateSession(queryClient)
    },
    meta: { showsError: true },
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
        <TextInput
          label={t('common.email')}
          type="email"
          autoComplete="email"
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
        <PasswordInput
          label={t('account.password')}
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          description={mode === 'register' ? t('account.passwordLength') : undefined}
          withAsterisk
          key={form.key('password')}
          {...form.getInputProps('password')}
        />
        {mode === 'register' ? (
          <Checkbox
            label={t('common.emailNews')}
            description={t('common.nowNewFeatures')}
            key={form.key('newsEmails')}
            {...form.getInputProps('newsEmails', { type: 'checkbox' })}
          />
        ) : null}
        <Group>
          <Button type="submit" loading={mutation.isPending}>
            {mode === 'login' ? t('common.logIn') : t('account.createAccount')}
          </Button>
        </Group>
        <ErrorAlert
          error={mutation.error}
          title={mode === 'login' ? t('account.loginFailed') : t('account.createAccountFailed')}
        />
        <Text size="xs" c="dimmed">
          {t('account.tricksListsPractice')}
        </Text>
      </Stack>
    </form>
  )
}
