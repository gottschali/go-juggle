import { Box, Group, Paper, Stack, Text } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { addCommunityTrick, trickQueries } from '../../api/tricks'
import { fromTrickAnimation, trickAnimatorProp } from '../../lib/animatorSettings'
import { invalidateTrickLibrary } from '../../lib/invalidate'
import { failedText } from '../../lib/translationText'
import { CommunityLibraryAction } from '../CommunityCatalogPanel'
import { PatternPreview } from '../PatternPreview'
import stretched from '../StretchedLink.module.css'
import { TrickCard } from '../TrickTable'
import { useTranslation } from 'react-i18next'

/**
 * The community's trick of the week, juggled beside its card, with the way
 * into the library. Nothing while the community has no trick to pick.
 */
export function TrickOfTheWeek() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const options = trickQueries.weekly()
  const { data } = useQuery(options)
  const add = useMutation({
    mutationFn: addCommunityTrick,
    meta: { errorTitle: failedText('add', t('tricks.theTrick')), startsGuest: true },
    onSuccess: () => {
      queryClient.setQueryData(
        options.queryKey,
        (item) => item && { ...item, inLibrary: true, archived: false },
      )
      invalidateTrickLibrary(queryClient)
    },
  })
  if (!data) return null
  const { trick, inLibrary, archived } = data
  return (
    <Paper p="md" className={stretched.card}>
      <Group gap="md" align="center">
        {trick.siteswap ? (
          // Above the card on a phone, centred there.
          <Box mx={{ base: 'auto', sm: 0 }}>
            <PatternPreview
              pattern={trick.siteswap}
              motion={fromTrickAnimation(trick.animation, trick.prop)}
              prop={trickAnimatorProp(trick.animation, trick.prop)}

              size={140}
            />
          </Box>
        ) : null}
        <Stack gap="xs" flex={1} miw={220}>
          <Text size="xs" tt="uppercase" fw={700} c="dimmed">
            {t('landing.trickOfTheWeek')}
          </Text>
          <TrickCard
            row={{ trick, lastPracticedAt: null }}
            linked
            withoutLastPracticed
            actions={
              <CommunityLibraryAction
                trick={trick}
                inLibrary={inLibrary}
                archived={archived}
                disabled={add.isPending}
                loading={add.isPending}
                onAdd={() => add.mutate(trick.id)}
              />
            }
          />
        </Stack>
      </Group>
    </Paper>
  )
}
