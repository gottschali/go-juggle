import { Box, Group, Paper, Stack, Title } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { addCommunityTrick, trickQueries } from '../../api/tricks'
import { fromTrickAnimation, trickAnimatorProp } from '../../lib/animatorSettings'
import { invalidateTrickLibrary } from '../../lib/invalidate'
import { failedText } from '../../lib/translationText'
import { CommunityLibraryAction } from '../CommunityLibraryAction'
import { PatternPreview } from '../PatternPreview'
import stretched from '../StretchedLink.module.css'
import { TrickCard } from '../TrickCard'
import { useTranslation } from 'react-i18next'

/**
 * The community's trick of the week, juggled beside its card, with the way
 * into the library. Nothing while the community has no trick to pick, and
 * `loading` until that is known.
 */
export function TrickOfTheWeek({ loading = null }: { loading?: ReactNode }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const options = trickQueries.weekly()
  const { data, isPending } = useQuery(options)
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
  if (isPending) return loading
  if (!data) return null
  const { trick, inLibrary, archived } = data
  return (
    <Stack gap="sm">
      <Title order={2} size="h3">
        {t('landing.trickOfTheWeek')}
      </Title>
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
          <Box flex={1} miw={220}>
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
          </Box>
        </Group>
      </Paper>
    </Stack>
  )
}
