import { ActionIcon, Text, Tooltip } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { lazy, Suspense, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { trickLabel, trickQueries } from '../api/tricks'
import type { Trick } from '../api/types'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { CopyIcon } from '../icons'

// The tables of tricks load once the search opens.
const TrickSearchModal = lazy(() =>
  import('./TrickSearchModal').then((m) => ({ default: m.TrickSearchModal })),
)

/**
 * Starts from how another trick is animated: a search of the library and the
 * community's tricks, and the picked one handed on. One with no animation of
 * its own is only named as such.
 */
export function CopyAnimation({ onCopy }: { onCopy: (trick: Trick) => void }) {
  const { t } = useTranslation()
  const [opened, setOpened] = useState(false)
  const [without, setWithout] = useState<string | null>(null)
  const loggedIn = Boolean(useCurrentUser().data)
  const library = useQuery({ ...trickQueries.library(), enabled: opened && loggedIn })
  return (
    <>
      <Tooltip label={t('animator.harness.copyAnimation')}>
        <ActionIcon
          size="lg"
          variant="light"
          aria-label={t('animator.harness.copyAnimation')}
          onClick={() => setOpened(true)}
        >
          <CopyIcon size={16} />
        </ActionIcon>
      </Tooltip>
      {without ? (
        <Text size="xs" c="dimmed" role="status">
          {t('animator.harness.noAnimation', { trick: without })}
        </Text>
      ) : null}
      {opened ? (
        <Suspense fallback={null}>
          <TrickSearchModal
            opened
            onClose={() => setOpened(false)}
            rows={(library.data ?? []).map((trick) => ({ trick }))}
            communitySearch=""
            onPick={(trick) => {
              setOpened(false)
              setWithout(trick.animation ? null : trickLabel(trick))
              if (trick.animation) onCopy(trick)
            }}
          />
        </Suspense>
      ) : null}
    </>
  )
}
