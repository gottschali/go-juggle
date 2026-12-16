import {
  ActionIcon,
  Button,
  Code,
  CopyButton,
  Group,
  Stack,
  Text,
  Textarea,
  Tooltip,
} from '@mantine/core'
import { useState } from 'react'
import { CopyIcon, DoneIcon, ReportIcon } from '../icons'
import { reportAddress, reportMailto } from '../lib/errorReport'
import { useTranslation } from 'react-i18next'

interface ErrorReportProps {
  /** The email's subject. */
  subject: string
  /** What went wrong, as shown and as sent: the error and its stack, or the missing URL. */
  details: string
}

/**
 * What went wrong, to copy or to send: the details as they are, a box for
 * what the visitor was doing, and a button that opens their mail app with
 * both (and the page, build and browser) addressed to the maintainers.
 * For the error and not-found pages.
 */
export function ErrorReport({ subject, details }: ErrorReportProps) {
  const { t } = useTranslation()
  const [description, setDescription] = useState('')
  return (
    <Stack gap="sm" w="100%">
      <div>
        <Group justify="space-between" mb={4}>
          <Text size="sm" fw={500}>
            {t('errors.details', 'Details')}
          </Text>
          <CopyButton value={details}>
            {({ copied, copy }) => (
              <Tooltip
                label={
                  copied
                    ? t('shared.copied', 'Copied')
                    : t('errors.copyTheDetails', 'Copy the details')
                }
              >
                <ActionIcon
                  onClick={copy}
                  aria-label={
                    copied
                      ? t('shared.copied', 'Copied')
                      : t('errors.copyTheDetails', 'Copy the details')
                  }
                >
                  {copied ? <DoneIcon size={16} /> : <CopyIcon size={16} />}
                </ActionIcon>
              </Tooltip>
            )}
          </CopyButton>
        </Group>
        {/* It scrolls, so it takes focus for a keyboard to scroll it. */}
        <Code block tabIndex={0} style={{ maxHeight: 220, overflow: 'auto' }}>
          {details}
        </Code>
      </div>
      <Textarea
        label={t('errors.whatWereYouDoing', 'What were you doing?')}
        description={t(
          'errors.optionalGoesIntoTheEmailToReportAddress',
          'Optional. Goes into the email to {{reportAddress}}, with the details above.',
          { reportAddress },
        )}
        placeholder={t('errors.iFollowedALinkFrom', 'I followed a link from...')}
        autosize
        minRows={2}
        maxRows={6}
        value={description}
        onChange={(event) => setDescription(event.currentTarget.value)}
      />
      <Group justify="flex-end">
        <Button
          component="a"
          href={reportMailto(subject, details, description)}
          variant="light"
          leftSection={<ReportIcon size={18} />}
        >
          {t('errors.emailTheReport', 'Email the report')}
        </Button>
      </Group>
    </Stack>
  )
}
