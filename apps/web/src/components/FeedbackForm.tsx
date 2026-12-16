import { Alert, Button, Group, Modal, Stack, Text, TextInput, Textarea, Title } from '@mantine/core'
import { isEmail, useForm } from '@mantine/form'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import { ErrorAlert } from './ErrorAlert'
import { sendFeedback } from '../api/feedback'
import { trickLabel } from '../api/tricks'
import type { Trick } from '../api/types'
import { achievedColor } from '../colors'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { uuidv7 } from '../lib/uuid'
import { useTranslation } from 'react-i18next'
import { lowercaseFirst } from '../lib/translationText'
import i18next from 'i18next'

const MAX_MESSAGE = 5000

/**
 * A message to the people who make Go Juggle: an idea, a bug, a thank-you.
 * It lands on the admin page, with the page it was sent from. Signed in,
 * the account is attached; signed out, an address to answer at is optional.
 * For a crash with its details, the error pages have ErrorReport instead.
 */
export function FeedbackForm({ trick }: { trick?: Pick<Trick, 'id' | 'name' | 'siteswap'> }) {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const { data: user } = useCurrentUser()
  const registered = user?.isGuest === false
  // A guest or signed-out visitor can supply a reply address once the session is known.
  const offersEmail = user === null || user?.isGuest === true
  const [sent, setSent] = useState(false)
  const form = useForm({
    mode: 'uncontrolled',
    initialValues: { message: '', email: '' },
    validate: {
      message: (value) =>
        !value.trim()
          ? t('ui.writeAMessage', 'Write a message')
          : value.length > MAX_MESSAGE
            ? t('ui.atMostMaxMessageCharacters', 'At most {{MAX_MESSAGE}} characters', {
                MAX_MESSAGE,
              })
            : null,
      email: (value) =>
        !offersEmail || !value.trim()
          ? null
          : isEmail(t('ui.notAnEmailAddress', 'Not an email address'))(value),
    },
  })

  const mutation = useMutation({
    mutationFn: ({ message, email }: typeof form.values) =>
      sendFeedback({
        id: uuidv7(),
        message,
        trickId: trick?.id,
        email: offersEmail && email.trim() ? email : undefined,
        page: pathname,
      }),
    onSuccess: () => {
      setSent(true)
      form.reset()
    },
    meta: { showsError: true },
  })

  if (sent) {
    return (
      <Alert color={achievedColor} title={t('ui.thanksItsOnItsWay', "Thanks, it's on its way")}>
        <Stack gap="xs" align="flex-start">
          <Text size="sm">{t('ui.weReadEveryMessage', 'We read every message.')}</Text>
          <Button variant="subtle" size="compact-sm" onClick={() => setSent(false)}>
            {t('ui.sendAnother', 'Send another')}
          </Button>
        </Stack>
      </Alert>
    )
  }

  return (
    <form onSubmit={form.onSubmit((values) => mutation.mutate(values))}>
      <Stack gap="xs">
        {trick && (
          <Text size="sm">
            {t('ui.about', 'About')} {trickLabel(trick)}
          </Text>
        )}
        <Textarea
          label={t('shared.yourNoun', 'Your {{noun}}', {
            noun: lowercaseFirst(t('shared.feedback', 'Feedback')),
          })}
          placeholder={t(
            'ui.anIdeaSomethingThatDidntWorkAPatternWe',
            "An idea, something that didn't work, a pattern we should know...",
          )}
          autosize
          minRows={3}
          maxRows={10}
          withAsterisk
          key={form.key('message')}
          {...form.getInputProps('message')}
        />
        {registered ? (
          <Text size="xs" c="dimmed">
            {t(
              'ui.sentWithYourAccountSoWeCanAnswerYou',
              'Sent with your account, so we can answer you.',
            )}
          </Text>
        ) : offersEmail ? (
          <TextInput
            label={t('shared.yourNoun', 'Your {{noun}}', {
              noun: lowercaseFirst(t('shared.email', 'Email')),
            })}
            description={t('ui.optionalIfYoudLikeAnAnswer', "Optional, if you'd like an answer.")}
            type="email"
            autoComplete="email"
            key={form.key('email')}
            {...form.getInputProps('email')}
          />
        ) : null}
        <Group>
          <Button type="submit" loading={mutation.isPending}>
            {t('ui.sendFeedback', 'Send feedback')}
          </Button>
        </Group>
        <ErrorAlert error={mutation.error} title={t('ui.notSent', 'Not sent')} />
      </Stack>
    </form>
  )
}

/**
 * FeedbackForm under its own heading, at the end of a page (about, the
 * help index); `#feedback` links straight to it.
 */
export function FeedbackSection() {
  const { t } = useTranslation()
  return (
    <Stack gap="xs" id="feedback" mt="xl">
      <Title order={2}>{t('ui.sendFeedback', 'Send feedback')}</Title>
      <Text c="dimmed" size="sm">
        {t(
          'ui.somethingMissingBrokenOrJustNiceTellUs',
          'Something missing, broken, or just nice? Tell us here.',
        )}
      </Text>
      <FeedbackForm />
    </Stack>
  )
}

/**
 * FeedbackForm in a dialog: the one feedback dialog, opened from a menu's
 * "Suggest a change or report", or a beta mark's click.
 */
export function FeedbackModal({
  opened,
  onClose,
  title = i18next.t('ui.sendFeedback', 'Send feedback'),
  trick,
}: {
  opened: boolean
  onClose: () => void
  title?: string
  trick?: Pick<Trick, 'id' | 'name' | 'siteswap'>
}) {
  return (
    <Modal opened={opened} title={title} onClose={onClose}>
      <FeedbackForm trick={trick} />
    </Modal>
  )
}
