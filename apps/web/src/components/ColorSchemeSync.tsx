import { useMantineColorScheme } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { fetchSettings } from '../api/settings'
import { useCurrentUser } from '../hooks/useCurrentUser'

/**
 * Applies the signed-in user's color scheme setting (light, dark, or auto
 * for the system's). Mantine also keeps the choice in local storage, so
 * the next visit starts in it before the settings have loaded.
 */
export function ColorSchemeSync() {
  const meQuery = useCurrentUser()
  const settingsQuery = useQuery({
    queryKey: ['settings'],
    queryFn: fetchSettings,
    enabled: Boolean(meQuery.data),
  })
  const wanted = settingsQuery.data?.colorScheme
  const { colorScheme, setColorScheme } = useMantineColorScheme()
  useEffect(() => {
    if (wanted && wanted !== colorScheme) setColorScheme(wanted)
  }, [wanted, colorScheme, setColorScheme])
  return null
}
