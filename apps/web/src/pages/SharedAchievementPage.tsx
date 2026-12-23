import { Anchor, Container, Loader, Paper, Stack, Title } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { HTTPError } from 'ky'
import { Link, useParams } from 'react-router-dom'
import { achievementQueries } from '../api/achievements'
import { ErrorAlert } from '../components/ErrorAlert'
import { AchievementSnapshot } from './profile/AchievementSnapshot'
import { trickHref } from '../lib/routes'
import { useTranslation } from 'react-i18next'
import { loadingText, failedText } from '../lib/translationText'

export default function SharedAchievementPage() {
  const { t } = useTranslation()
  const { token = '' } = useParams()
  const query = useQuery(achievementQueries.share(token))

  return (
    <Container size="sm">
      {query.isError ? (
        query.error instanceof HTTPError && query.error.response.status === 404 ? (
          <Title order={2}>{t('goals.sharedAchievement.achievementUnavailable')}</Title>
        ) : (
          <ErrorAlert
            error={query.error}
            title={failedText('load', t('goals.sharedAchievement.achievement'))}
          />
        )
      ) : !query.data ? (
        <Loader aria-label={loadingText(t('goals.sharedAchievement.achievement'))} />
      ) : (
        <Paper p="lg">
          <Stack align="flex-start">
            <AchievementSnapshot achievement={query.data.content} />
            {query.data.trickId && (
              <Anchor component={Link} to={trickHref(query.data.trickId)}>
                {t('goals.sharedAchievement.openTrick')}
              </Anchor>
            )}
          </Stack>
        </Paper>
      )}
    </Container>
  )
}
