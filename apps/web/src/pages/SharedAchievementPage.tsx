import { Anchor, Container, Loader, Paper, Stack, Text, Title } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { HTTPError } from 'ky'
import { Link, useParams } from 'react-router-dom'
import { achievementQueries } from '../api/achievements'
import { ErrorAlert } from '../components/ErrorAlert'
import { achievementText, achievementTitle } from '../lib/achievementText'
import { MilestoneHighlight } from './profile/MilestoneCelebration'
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
            {query.data.content.kind === 'milestone' ? (
              <MilestoneHighlight milestone={query.data.content} />
            ) : (
              <>
                <Title order={2}>{achievementTitle(query.data.content)}</Title>
                <Text>{achievementText(query.data.content)}</Text>
              </>
            )}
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
