import { Anchor, Button, Group, Modal, Stack, Text, Textarea, TextInput } from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { listQueries } from '../api/lists'
import { publishTrick, trickLabel, trickQueries, mergeIntoCommunityTrick } from '../api/tricks'
import type { PublicationPreview, Trick } from '../api/types'
import { trickHref } from '../lib/routes'
import { ErrorAlert } from './ErrorAlert'

type CommunityMatch = PublicationPreview['matches'][number]

function matchLabel(trick: Trick, match: CommunityMatch) {
  const name = match.name ?? trick.siteswap ?? 'Community trick'
  return match.props == null ? name : `${name} (${match.props} props)`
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
      title={mode === 'publish' && !target ? 'Publish to community' : 'Use community version'}
    >
      {target ? (
        <Stack gap="sm">
          <Text size="sm">
            Replace “{trickLabel(trick)}” with “{matchLabel(trick, target)}”. Practice data,
            personal notes, tags, and list entries move to the community trick. Your private links
            and description stay out of the community entry.
          </Text>
          <ErrorAlert error={merge.error} title="Could not use the community version" />
          <Group justify="flex-end">
            <Button
              variant="subtle"
              disabled={merge.isPending}
              onClick={() => {
                setTarget(null)
                merge.reset()
              }}
            >
              Back
            </Button>
            <Button onClick={() => merge.mutate(target.id)} loading={merge.isPending}>
              Use community version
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
                Anyone can see the trick after you publish it. Moderators can edit it, and you keep
                credit for publishing it. Your practice and personal notes stay private.
              </Text>
            )}
            <ErrorAlert error={preview.error} title="Could not check for community matches" />
            {matches.length > 0 && (
              <Stack gap={4}>
                <Text size="sm" fw={600}>
                  Similar community tricks
                </Text>
                <Stack component="ul" gap={4} my={0} ps="md">
                  {matches.map((match) => (
                    <Text component="li" size="sm" key={match.id}>
                      <Group gap="xs" justify="space-between">
                        <Anchor
                          component={Link}
                          to={trickHref(match.id)}
                          target="_blank"
                          rel="noopener"
                        >
                          {matchLabel(trick, match)}
                        </Anchor>
                        {match.canUse && (
                          <Button
                            type="button"
                            size="sm"
                            variant="subtle"
                            aria-label={`Use this version of ${matchLabel(trick, match)}`}
                            onClick={() => setTarget(match)}
                          >
                            Use this version
                          </Button>
                        )}
                      </Group>
                    </Text>
                  ))}
                </Stack>
              </Stack>
            )}
            {mode === 'use' && preview.data && matches.length === 0 && (
              <Text size="sm">There’s no matching community version yet.</Text>
            )}
            {mode === 'publish' && (
              <>
                <TextInput
                  label="Public name"
                  value={publicName}
                  onChange={(event) => setName(event.currentTarget.value)}
                  disabled={!preview.data}
                  required={!trick.siteswap}
                  maxLength={60}
                />
                <Textarea
                  label="Public description"
                  value={description}
                  onChange={(event) => setDescription(event.currentTarget.value)}
                  maxLength={500}
                  autosize
                />
                <ErrorAlert error={publish.error} title="Could not publish the trick" />
              </>
            )}
            <Group justify="flex-end">
              <Button variant="subtle" onClick={onClose}>
                Cancel
              </Button>
              {mode === 'publish' && (
                <Button type="submit" disabled={!preview.data} loading={publish.isPending}>
                  Publish trick
                </Button>
              )}
            </Group>
          </Stack>
        </form>
      )}
    </Modal>
  )
}
