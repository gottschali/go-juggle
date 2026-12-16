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
      email: isEmail(t('shared.enterAnEmailAddress', 'Enter an email address')),
      username: (value, values) =>
        values.mode === 'register' && !USERNAME_PATTERN.test(value)
          ? t('shared.notAValidUsername', 'Not a valid username')
          : null,
      password: (value, values) =>
        !value
          ? t('shared.enterAPassword', 'Enter a password')
          : values.mode === 'register' && (value.length < 8 || value.length > 72)
            ? t('shared.use8To72Characters', 'Use 8 to 72 characters')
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
            { value: 'login', label: t('shared.logIn', 'Log in') },
            { value: 'register', label: t('logs.createAccount', 'Create account') },
          ]}
        />
        <Text size="xs" c="dimmed">
          {t('logs.theSiteswapToolsNeedNoAccount', 'The siteswap tools need no account.')}{' '}
          <HelpPreview topic="account">
            <Anchor component={Link} to={helpHref('account')} size="xs" inherit>
              {t('logs.whatAnAccountIsFor', 'What an account is for')}
            </Anchor>
          </HelpPreview>
        </Text>
        <TextInput
          label={t('shared.email', 'Email')}
          type="email"
          autoComplete="email"
          withAsterisk
          key={form.key('email')}
          {...form.getInputProps('email')}
        />
        {mode === 'register' ? (
          <TextInput
            label={t('shared.username', 'Username')}
            description={t(
              'shared.to20LettersDigitsDotsDashesOrUnderscores',
              '4 to 20 letters, digits, dots, dashes, or underscores. Shown to others instead of your email.',
            )}
            autoComplete="username"
            withAsterisk
            key={form.key('username')}
            {...form.getInputProps('username')}
          />
        ) : null}
        <PasswordInput
          label={t('shared.password', 'Password')}
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          description={
            mode === 'register' ? t('shared.to72Characters', '8 to 72 characters') : undefined
          }
          withAsterisk
          key={form.key('password')}
          {...form.getInputProps('password')}
        />
        {mode === 'register' ? (
          <Checkbox
            label={t('shared.emailMeAboutNews', 'Email me about news')}
            description={t(
              'shared.nowAndThenAboutNewFeaturesYourAddressIs',
              'Now and then, about new features. Your address is never shared with third parties.',
            )}
            key={form.key('newsEmails')}
            {...form.getInputProps('newsEmails', { type: 'checkbox' })}
          />
        ) : null}
        <Group>
          <Button type="submit" loading={mutation.isPending}>
            {mode === 'login'
              ? t('shared.logIn', 'Log in')
              : t('logs.createAccount', 'Create account')}
          </Button>
        </Group>
        <ErrorAlert
          error={mutation.error}
          title={
            mode === 'login'
              ? t('shared.loginFailed', 'Login failed')
              : t('shared.couldNotCreateAccount', 'Could not create account')
          }
        />
        <Text size="xs" c="dimmed">
          {t(
            'logs.yourTricksListsAndPracticeLogsAreStored',
            'Your tricks, lists, and practice logs are stored on the server under this account.',
          )}
        </Text>
      </Stack>
    </form>
  )
}
