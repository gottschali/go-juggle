import { Anchor, Button, Group, Modal, Stack, Text, Textarea, TextInput } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { listQueries } from '../api/lists'
import { publishTrick, trickLabel, trickQueries, mergeIntoCommunityTrick } from '../api/tricks'
import type { PublicationPreview, Trick } from '../api/types'
import { trickHref } from '../lib/routes'
import { ErrorAlert } from './ErrorAlert'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'

type CommunityMatch = PublicationPreview['matches'][number]

function matchLabel(trick: Trick, match: CommunityMatch) {
  const name = match.name ?? trick.siteswap ?? 'Community trick'
  return match.props == null
    ? name
    : i18next.t('trick.nameProps', '{{name}} ({{props}} props)', { name, props: match.props })
}

/** Reviews catalog matches before publishing a trick or using its community version. */
export function PublishTrickModal({
  trick,
  mode = 'publish',
  onClose,
}: {
  trick: Trick
  mode?: 'publish' | 'use'
  onClose: () => void
}) {
  const { t } = useTranslation()
  const preview = useQuery(trickQueries.publication(trick.id))
  const [name, setName] = useState<string | null>(null)
  const [description, setDescription] = useState(trick.description ?? '')
  const [target, setTarget] = useState<CommunityMatch | null>(null)
  const publicName = name ?? preview.data?.name ?? ''
  const matches = (preview.data?.matches ?? []).filter(
    (match) => mode === 'publish' || match.canUse,
  )
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const publish = useMutation({
    mutationFn: () => publishTrick(trick.id, { name: publicName, description }),
    onSuccess: (published) => {
      queryClient.setQueryData(trickQueries.detail(trick.id).queryKey, published)
      queryClient.invalidateQueries({ queryKey: trickQueries.all() })
      queryClient.invalidateQueries({ queryKey: listQueries.all() })
      onClose()
    },
    meta: { showsError: true },
  })
  const merge = useMutation({
    mutationFn: (targetId: string) => mergeIntoCommunityTrick(trick.id, targetId),
    onSuccess: (merged) => {
      queryClient.setQueryData(trickQueries.detail(trick.id).queryKey, merged)
      queryClient.setQueryData(trickQueries.detail(merged.id).queryKey, merged)
      queryClient.invalidateQueries()
      navigate(trickHref(merged.id), { replace: true })
      onClose()
    },
    meta: { showsError: true },
  })

  return (
    <Modal
      opened
      onClose={onClose}
      title={
        mode === 'publish' && !target
          ? t('trick.publishToCommunity', 'Publish to community')
          : t('trick.useCommunityVersion', 'Use community version')
      }
    >
      {target ? (
        <Stack gap="sm">
          <Text size="sm">
            {t(
              'trick.replaceTrickWithCommunityVersion',
              'Replace “{{trick}}” with “{{communityTrick}}”? Practice data, personal notes, tags, and list entries move to the community trick. Other tricks that refer to this one will link to the community version.',
              { trick: trickLabel(trick), communityTrick: matchLabel(trick, target) },
            )}
          </Text>
          <ErrorAlert
            error={merge.error}
            title={t('trick.couldNotUseTheCommunityVersion', 'Could not use the community version')}
          />
          <Group justify="flex-end">
            <Button
              variant="subtle"
              disabled={merge.isPending}
              onClick={() => {
                setTarget(null)
                merge.reset()
              }}
            >
              {t('common:back', 'Back')}
            </Button>
            <Button onClick={() => merge.mutate(target.id)} loading={merge.isPending}>
              {t('trick.useCommunityVersion', 'Use community version')}
            </Button>
          </Group>
        </Stack>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (mode === 'publish' && preview.data) publish.mutate()
          }}
        >
          <Stack gap="sm">
            {mode === 'publish' && (
              <Text size="sm">
                {t(
                  'trick.anyoneCanSeeTheTrickAfterYouPublishIt',
                  'Anyone can see the trick after you publish it. Moderators can edit it, and you keep credit for publishing it. Your practice and personal notes stay private.',
                )}
              </Text>
            )}
            <ErrorAlert
              error={preview.error}
              title={t(
                'trick.couldNotCheckForCommunityMatches',
                'Could not check for community matches',
              )}
            />
            {matches.length > 0 && (
              <Stack gap={4}>
                <Text size="sm" fw={600}>
                  {t('trick.similarCommunityTricks', 'Similar community tricks')}
                </Text>
                <Stack component="ul" gap={4} my={0} ps="md">
                  {matches.map((match) => (
                    <Text component="li" size="sm" key={match.id}>
                      <Group gap="xs" justify="space-between">
                        <Anchor component={Link} to={trickHref(match.id)}>
                          {matchLabel(trick, match)}
                        </Anchor>
                        {match.canUse && (
                          <Button
                            type="button"
                            size="xs"
                            variant="subtle"
                            aria-label={t(
                              'trick.useThisVersionOfMatchLabel',
                              'Use this version of {{matchLabel}}',
                              { matchLabel: matchLabel(trick, match) },
                            )}
                            onClick={() => setTarget(match)}
                          >
                            {t('trick.useThisVersion', 'Use this version')}
                          </Button>
                        )}
                      </Group>
                    </Text>
                  ))}
                </Stack>
              </Stack>
            )}
            {mode === 'use' && preview.data && matches.length === 0 && (
              <Text size="sm">
                {t(
                  'trick.theresNoMatchingCommunityVersionYet',
                  'There’s no matching community version yet.',
                )}
              </Text>
            )}
            {mode === 'publish' && (
              <>
                <TextInput
                  label={t('trick.publicName', 'Public name')}
                  value={publicName}
                  onChange={(event) => setName(event.currentTarget.value)}
                  disabled={!preview.data}
                  required={!trick.siteswap}
                  maxLength={60}
                />
                <Textarea
                  label={t('trick.publicDescription', 'Public description')}
                  value={description}
                  onChange={(event) => setDescription(event.currentTarget.value)}
                  maxLength={500}
                  autosize
                />
                <ErrorAlert
                  error={publish.error}
                  title={t('trick.couldNotPublishTheTrick', 'Could not publish the trick')}
                />
              </>
            )}
            <Group justify="flex-end">
              <Button variant="subtle" onClick={onClose}>
                {t('common:cancel', 'Cancel')}
              </Button>
              {mode === 'publish' && (
                <Button type="submit" disabled={!preview.data} loading={publish.isPending}>
                  {t('trick.publishTrick', 'Publish trick')}
                </Button>
              )}
            </Group>
          </Stack>
        </form>
      )}
    </Modal>
  )
}
