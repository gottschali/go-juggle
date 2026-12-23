import {
  Anchor,
  Button,
  Checkbox,
  Group,
  Modal,
  Stack,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { listQueries } from '../api/lists'
import { publishTrick, trickLabel, trickQueries, mergeIntoCommunityTrick } from '../api/tricks'
import type { PublicationPreview, Trick } from '../api/types'
import { moveTrickClips } from '../lib/localClips'
import { notifyFailure } from '../lib/notify'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { trickHref } from '../lib/routes'
import { ErrorAlert } from './ErrorAlert'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'
import { failedText } from '../lib/translationText'

type CommunityMatch = PublicationPreview['matches'][number]

function matchLabel(trick: Trick, match: CommunityMatch) {
  const name = match.name ?? trick.siteswap ?? 'Community trick'
  return match.props == null
    ? name
    : i18next.t('tricks.publishTrick.nameProps', { name, props: match.props })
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
  const user = useCurrentUser().data
  const preview = useQuery(trickQueries.publication(trick.id))
  const links = useQuery({ ...trickQueries.links(trick.id), enabled: mode === 'publish' })
  const [selected, setSelected] = useState<string[]>([])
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
    mutationFn: () =>
      publishTrick(trick.id, {
        name: publicName,
        description,
        ...(selected.length ? { publicLinkIds: selected } : {}),
      }),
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
    onSuccess: async (merged) => {
      if (user)
        await moveTrickClips(user.id, trick.id, merged.id).catch((error) =>
          notifyFailure(error, t('clips.moveFailed')),
        )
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
          ? t('tricks.publishCommunity')
          : t('tricks.useCommunityVersion')
      }
    >
      {target ? (
        <Stack gap="sm">
          <Text size="sm">
            {t('tricks.publishTrick.replaceTrickCommunityTrick', {
              trick: trickLabel(trick),
              communityTrick: matchLabel(trick, target),
            })}
          </Text>
          <ErrorAlert error={merge.error} title={t('tricks.publishTrick.useCommunityFailed')} />
          <Group justify="flex-end">
            <Button
              variant="subtle"
              disabled={merge.isPending}
              onClick={() => {
                setTarget(null)
                merge.reset()
              }}
            >
              {t('common.back')}
            </Button>
            <Button onClick={() => merge.mutate(target.id)} loading={merge.isPending}>
              {t('tricks.useCommunityVersion')}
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
            {mode === 'publish' && <Text size="sm">{t('tricks.publishTrick.anyoneSeeTrick')}</Text>}
            <ErrorAlert
              error={preview.error}
              title={failedText('check', t('tricks.publishTrick.forCommunityMatches'))}
            />
            {matches.length > 0 && (
              <Stack gap={4}>
                <Text size="sm" fw={600}>
                  {t('tricks.publishTrick.similarCommunityTricks')}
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
                            aria-label={t('tricks.publishTrick.useVersionMatchLabel', {
                              matchLabel: matchLabel(trick, match),
                            })}
                            onClick={() => setTarget(match)}
                          >
                            {t('tricks.publishTrick.useVersion')}
                          </Button>
                        )}
                      </Group>
                    </Text>
                  ))}
                </Stack>
              </Stack>
            )}
            {mode === 'use' && preview.data && matches.length === 0 && (
              <Text size="sm">{t('tricks.publishTrick.theresNoMatching')}</Text>
            )}
            {mode === 'publish' && (
              <>
                <TextInput
                  label={t('tricks.publishTrick.publicName')}
                  value={publicName}
                  onChange={(event) => setName(event.currentTarget.value)}
                  disabled={!preview.data}
                  required={!trick.siteswap}
                  maxLength={60}
                />
                <Textarea
                  label={t('tricks.publishTrick.publicDescription')}
                  value={description}
                  onChange={(event) => setDescription(event.currentTarget.value)}
                  maxLength={500}
                  autosize
                />
                {links.data?.some((link) => link.private) && (
                  <Checkbox.Group
                    label={t('tricks.publishTrick.shareLinks')}
                    value={selected}
                    onChange={setSelected}
                  >
                    <Stack mt="xs" gap="xs">
                      {links.data
                        .filter((link) => link.private)
                        .map((link) => (
                          <Checkbox
                            key={link.id}
                            disabled={publish.isPending}
                            value={link.id}
                            label={
                              <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
                                {link.label && <strong>{link.label} </strong>}
                                {link.url}
                              </Text>
                            }
                          />
                        ))}
                    </Stack>
                  </Checkbox.Group>
                )}
                <ErrorAlert error={links.error} title={t('tricks.publishTrick.shareLinks')} />
                <ErrorAlert
                  error={publish.error}
                  title={failedText('publish', t('tricks.theTrick'))}
                />
              </>
            )}
            <Group justify="flex-end">
              <Button variant="subtle" onClick={onClose}>
                {t('common.cancel')}
              </Button>
              {mode === 'publish' && (
                <Button type="submit" disabled={!preview.data} loading={publish.isPending}>
                  {t('tricks.publishTrick.publishTrick')}
                </Button>
              )}
            </Group>
          </Stack>
        </form>
      )}
    </Modal>
  )
}
