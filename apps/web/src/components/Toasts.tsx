import { Notifications } from '@mantine/notifications'

/**
 * Where toasts (`lib/notify.ts`) show, at most three at a time. Imported
 * on demand (`lazyToasts.ts`), as `notify` imports @mantine/notifications,
 * so neither is in the first load.
 */
export default function Toasts() {
  return <Notifications limit={3} />
}
