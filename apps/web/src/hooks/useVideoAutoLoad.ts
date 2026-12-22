import { useLocalStorage } from '@mantine/hooks'

/** Only an explicit opt-in in this browser should cause requests to the provider. */
export function useVideoAutoLoad(provider: 'Instagram' | 'YouTube') {
  return useLocalStorage({
    key: `${provider.toLowerCase()}-auto-load`,
    defaultValue: false,
    getInitialValueInEffect: false,
    deserialize: (value) => value === 'true',
  })
}
