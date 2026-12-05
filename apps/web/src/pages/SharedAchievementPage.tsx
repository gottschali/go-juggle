import { Anchor, Button, Container, Loader, Paper, Stack, Text, Title } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { HTTPError } from 'ky'
import { Link, useParams } from 'react-router-dom'
import { achievementQueries, revokeAchievementShare } from '../api/achievements'
import { ErrorAlert } from '../components/ErrorAlert'
import { achievementText, achievementTitle } from '../lib/achievementText'
import { MilestoneHighlight } from './profile/MilestoneCelebration'
import { trickHref } from '../lib/routes'

export default function SharedAchievementPage() {
  const { token = '' } = useParams()
  const queryClient = useQueryClient()
  const query = useQuery(achievementQueries.share(token))
  const revoke = useMutation({
    mutationFn: () => revokeAchievementShare(token),
    meta: { showsError: true },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: achievementQueries.share(token).queryKey }),
  })

  return (
    <Container size="sm">
      {query.isError ? (
        query.error instanceof HTTPError && query.error.response.status === 404 ? (
          <Title order={2}>Achievement unavailable</Title>
        ) : (
          <ErrorAlert error={query.error} title="Could not load the achievement" />
        )
      ) : !query.data ? (
        <Loader aria-label="Loading achievement" />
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
                Open trick
              </Anchor>
            )}
            {query.data.owned && (
              <Button variant="light" loading={revoke.isPending} onClick={() => revoke.mutate()}>
                Turn off this share link
              </Button>
            )}
            {revoke.isError && (
              <ErrorAlert error={revoke.error} title="Could not turn off this link" />
            )}
          </Stack>
        </Paper>
      )}
    </Container>
  )
}
