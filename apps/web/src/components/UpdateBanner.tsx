import { Alert, Button, Group, Text } from '@mantine/core'
import { useEffect, useState } from 'react'
import {
  applyUpdate,
  checkForUpdate,
  UPDATE_CHECK_INTERVAL_MS,
  watchForUpdates,
} from '../lib/appUpdate'
import { ResetIcon } from '../icons'
import { infoColor } from '../colors'

/**
 * Looks for a newer version while the app is open (every hour, and whenever
 * it comes back to the foreground), and once one is downloaded offers to
 * switch to it. It doesn't switch by itself: the reload that takes could
 * throw away a half-typed log.
 */
export function UpdateBanner() {
  const [ready, setReady] = useState(false)

  useEffect(() => watchForUpdates(() => setReady(true)), [])

  useEffect(() => {
    const check = () => {
      void checkForUpdate().catch(() => {})
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') check()
    }
    const timer = setInterval(check, UPDATE_CHECK_INTERVAL_MS)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  if (!ready) return null
  return (
    <Alert
      color={infoColor}
      mb="md"
      withCloseButton
      onClose={() => setReady(false)}
      data-testid="update-banner"
    >
      <Group justify="space-between" wrap="wrap" gap="xs">
        <Text size="sm">A new version of Go Juggle is ready.</Text>
        <Button size="xs" leftSection={<ResetIcon size={14} />} onClick={() => void applyUpdate()}>
          Reload
        </Button>
      </Group>
    </Alert>
  )
}
