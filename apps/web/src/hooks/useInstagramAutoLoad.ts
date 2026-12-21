import { useLocalStorage } from '@mantine/hooks'

/** Only an explicit opt-in in this browser should cause requests to Instagram. */
export function useInstagramAutoLoad() {
  return useLocalStorage({
    key: 'instagram-auto-load',
    defaultValue: false,
    getInitialValueInEffect: false,
    deserialize: (value) => value === 'true',
  })
}
