import { Anchor, Button, Group, Loader, Modal, Paper, Stack, Text } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { trickLabel, trickQueries } from '../api/tricks'
import type { TrickGroup } from '../api/types'
import { MergeIcon } from '../icons'
import { trickHref } from '../lib/routes'
import { MergeTricksModal } from './MergeTricksModal'
import { useTranslation } from 'react-i18next'

/**
 * The user's tricks that share a pattern (1663, 3166 and 6631 are one
 * pattern), a group per pattern, each with a way to merge it.
 */
export function DuplicateTricksModal({
  opened,
  onClose,
}: {
  opened: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const query = useQuery({ ...trickQueries.duplicates(), enabled: opened })
  const [merging, setMerging] = useState<TrickGroup | null>(null)
  const groups = query.data ?? []
  return (
    <>
      <Modal
        opened={opened && !merging}
        onClose={onClose}
        title={t('trick.tricksOfTheSamePattern', 'Tricks of the same pattern')}
        size="lg"
      >
        {query.isLoading ? (
          <Loader />
        ) : groups.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t('trick.noTwoOfYourTricksShareAPattern', 'No two of your tricks share a pattern.')}
          </Text>
        ) : (
          <Stack gap="xs">
            <Text size="sm" c="dimmed">
              {t(
                'trick.theirSiteswapsAreRotationsOfEachOtherSo',
                'Their siteswaps are rotations of each other, so they are one pattern. Merge them to keep one trick with all their logs and goals.',
              )}
            </Text>
            {groups.map((g) => (
              <Paper key={g.pattern} p="xs" radius="sm" data-testid={`duplicates-${g.pattern}`}>
                <Group justify="space-between" wrap="nowrap">
                  <Stack gap={0} miw={0}>
                    <Text size="sm" fw={500}>
                      {g.pattern}
                    </Text>
                    <Text size="sm" truncate>
                      {g.tricks.map((t, i) => (
                        <span key={t.id}>
                          {i > 0 ? ', ' : ''}
                          {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- a router link (to, not href): Enter fires its click */}
                          <Anchor component={Link} to={trickHref(t.id)} onClick={onClose}>
                            {trickLabel(t)}
                          </Anchor>
                          {t.name && t.siteswap ? ` (${t.siteswap})` : ''}
                        </span>
                      ))}
                    </Text>
                  </Stack>
                  <Button
                    size="xs"
                    variant="light"
                    leftSection={<MergeIcon size={14} />}
                    onClick={() => setMerging(g)}
                  >
                    {t('shared.merge', 'Merge')}
                  </Button>
                </Group>
              </Paper>
            ))}
          </Stack>
        )}
      </Modal>
      {merging ? (
        <MergeTricksModal
          key={merging.pattern}
          opened
          tricks={merging.tricks}
          pattern={merging.pattern}
          onClose={() => setMerging(null)}
        />
      ) : null}
    </>
  )
}
