import {
  Alert,
  Button,
  Container,
  Group,
  Loader,
  Paper,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { HTTPError } from 'ky'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { answerPairing, deviceQueries } from '../api/devices'
import { warningColor } from '../colors'
import { ErrorAlert } from '../components/ErrorAlert'
import { LoginButton } from '../components/LoginButton'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { useUrlState } from '../lib/urlState'

/**
 * Where a juggler allows a watch to use their account. The watch opens it on
 * the phone with its code in the address, or shows the code to type here.
 */
export default function PairPage() {
  const { t } = useTranslation()
  const me = useCurrentUser()
  const [code, setCode] = useUrlState('pairingCode')
  return (
    <Container size="xs" px={0}>
      <Stack>
        <Title order={2}>{t('watch.pair.title')}</Title>
        {me.isLoading ? (
          <Loader />
        ) : !me.data ? (
          <Stack align="flex-start" gap="sm">
            <Text>{t('watch.pair.logInFirst')}</Text>
            <LoginButton size="md" variant="filled" />
          </Stack>
        ) : code ? (
          <AnswerPairing key={code} code={code} onOtherCode={() => void setCode(null)} />
        ) : (
          <EnterCode onEnter={(entered) => void setCode(entered)} />
        )}
      </Stack>
    </Container>
  )
}

function EnterCode({ onEnter }: { onEnter: (code: string) => void }) {
  const { t } = useTranslation()
  const [code, setCode] = useState('')
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (code.trim()) onEnter(code.trim())
      }}
    >
      <Stack align="flex-start">
        <TextInput
          label={t('watch.pair.code')}
          size="md"
          value={code}
          onChange={(event) => setCode(event.currentTarget.value.toUpperCase())}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={20}
        />
        <Button type="submit" disabled={!code.trim()}>
          {t('watch.pair.continue')}
        </Button>
      </Stack>
    </form>
  )
}

function AnswerPairing({ code, onOtherCode }: { code: string; onOtherCode: () => void }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const answer = useMutation({
    mutationFn: (allow: boolean) => answerPairing(code, allow),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: deviceQueries.list().queryKey }),
    meta: { showsError: true },
  })
  const waiting = useQuery({ ...deviceQueries.waiting(code), enabled: !answer.isSuccess })

  if (answer.isSuccess) {
    return (
      <Text role="status">
        {answer.variables ? t('watch.pair.connected') : t('watch.pair.refused')}
      </Text>
    )
  }
  if (waiting.isLoading) return <Loader />
  if (!waiting.data) {
    const { error } = waiting
    const expired = error instanceof HTTPError && error.response.status === 404
    return (
      <Stack align="flex-start">
        {expired ? (
          <Alert color={warningColor} title={t('watch.pair.codeFailed')} w="100%">
            {t('watch.pair.codeExpired')}
          </Alert>
        ) : (
          <ErrorAlert error={error} title={t('watch.pair.codeFailed')} w="100%" />
        )}
        <Button variant="light" onClick={onOtherCode}>
          {t('watch.pair.otherCode')}
        </Button>
      </Stack>
    )
  }
  return (
    <Stack>
      <Text>{t('watch.pair.wantsToConnect', { name: waiting.data.name })}</Text>
      <Paper p="md" radius="md">
        <Stack gap={4}>
          <Text size="sm">{t('watch.pair.compareCode')}</Text>
          <Text fz={28} fw={700} ff="monospace">
            {code}
          </Text>
        </Stack>
      </Paper>
      <Text size="sm">{t('watch.pair.mayDo')}</Text>
      <Text size="sm" c="dimmed">
        {t('watch.pair.nameUnchecked')}
      </Text>
      <ErrorAlert error={answer.error} />
      <Group>
        <Button onClick={() => answer.mutate(true)} loading={answer.isPending && answer.variables}>
          {t('watch.pair.connect')}
        </Button>
        <Button
          variant="default"
          onClick={() => answer.mutate(false)}
          loading={answer.isPending && !answer.variables}
        >
          {t('watch.pair.refuse')}
        </Button>
      </Group>
    </Stack>
  )
}
