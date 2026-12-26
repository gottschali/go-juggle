import { Button, Group } from '@mantine/core'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { setTrickAnimation, trickQueries } from '../api/tricks'
import type { Trick } from '../api/types'
import { ResetIcon, SaveIcon } from '../icons'
import {
  fromTrickAnimation,
  toTrickAnimation,
  type AnimatorSettings,
} from '../lib/animatorSettings'
import { ErrorText } from './ErrorAlert'
import { useTranslation } from 'react-i18next'

const same = (a: AnimatorSettings, b: AnimatorSettings, trick: Trick) =>
  JSON.stringify(toTrickAnimation(a, trick.prop)) ===
  JSON.stringify(toTrickAnimation(b, trick.prop))

/**
 * For the owner of the trick the Pattern Animator was opened from: saving
 * the animator's settings as the trick's own (how its page and preview
 * animate it), or going back to the defaults.
 */
export function TrickAnimationSave({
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
    <>
      <Group gap="xs">
        <Button
          size="xs"
          leftSection={<SaveIcon size={14} />}
          disabled={saved}
          loading={save.isPending && !save.variables}
          onClick={() => save.mutate(false)}
        >
          {t('practice.animationBar.saveTrick')}
        </Button>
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
      </Group>
      {save.error ? <ErrorText error={save.error} /> : null}
    </>
  )
}
