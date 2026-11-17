import { Button } from '@mantine/core'
import { useState } from 'react'
import { ResetIcon } from '../icons'

/**
 * Reloads into the new version, showing it is under way from the click until
 * the page goes: the new version can take a moment to take over.
 */
export function ReloadButton({ onReload }: { onReload: () => void }) {
  const [reloading, setReloading] = useState(false)
  return (
    <Button
      size="xs"
      leftSection={<ResetIcon size={14} />}
      loading={reloading}
      onClick={() => {
        setReloading(true)
        onReload()
      }}
    >
      Reload
    </Button>
  )
}
