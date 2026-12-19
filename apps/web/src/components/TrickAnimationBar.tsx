import { Anchor, Button, Group, Paper, Text } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { setTrickAnimation, trickLabel, trickQueries } from '../api/tricks'
import type { Trick } from '../api/types'
import { ResetIcon, SaveIcon } from '../icons'
import {
  fromTrickAnimation,
  toTrickAnimation,
  type AnimatorSettings,
} from '../lib/animatorSettings'
import { trickHref } from '../lib/routes'
import { ErrorText } from './ErrorAlert'
import { useTranslation, Trans } from 'react-i18next'

const same = (a: AnimatorSettings, b: AnimatorSettings, trick: Trick) =>
  JSON.stringify(toTrickAnimation(a, trick.prop)) ===
  JSON.stringify(toTrickAnimation(b, trick.prop))

/**
 * The Pattern Animator opened from a trick's page: which trick it animates,
 * and for its owner, saving the animator's settings as the trick's own
 * (how its page and preview animate it), or going back to the defaults.
 * Someone else's trick only links back to it.
 */
export function TrickAnimationBar({
  trick,
  settings,
}: {
  trick: Trick
  /** The animator's settings as they are now. */
  settings: AnimatorSettings
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const save = useMutation({
    mutationFn: (clear: boolean) =>
      setTrickAnimation(trick.id, clear ? null : toTrickAnimation(settings, trick.prop)),
    onSuccess: (updated) => {
      queryClient.setQueryData(trickQueries.detail(trick.id).queryKey, updated)
      void queryClient.invalidateQueries({ queryKey: trickQueries.all() })
    },
  })
  const stored = fromTrickAnimation(trick.animation, trick.prop)
  const saved = same(stored, settings, trick)
  return (
    <Paper radius="md" p="xs">
      <Group justify="space-between" gap="xs">
        <Text size="sm">
          <Trans
            i18nKey={
              !trick.owned
                ? 'practice.animationBar.animating'
                : saved
                  ? 'practice.animationBar.animatingSaved'
                  : 'practice.animationBar.animatingUnsaved'
            }
            values={{ trick: trickLabel(trick) }}
            components={{
              trick: (
                <Anchor component={Link} to={trickHref(trick.id)}>
                  {trickLabel(trick)}
                </Anchor>
              ),
            }}
          />
        </Text>
        {trick.owned ? (
          <Group gap="xs">
            {trick.animation ? (
              <Button
                size="xs"
                variant="subtle"
                leftSection={<ResetIcon size={14} />}
                loading={save.isPending && save.variables}
                onClick={() => save.mutate(true)}
              >
                {t('practice.animationBar.useDefaults')}
              </Button>
            ) : null}
            <Button
              size="xs"
              leftSection={<SaveIcon size={14} />}
              disabled={saved}
              loading={save.isPending && !save.variables}
              onClick={() => save.mutate(false)}
            >
              {t('practice.animationBar.saveTrick')}
            </Button>
          </Group>
        ) : null}
      </Group>
      {save.error ? <ErrorText error={save.error} /> : null}
    </Paper>
  )
}
