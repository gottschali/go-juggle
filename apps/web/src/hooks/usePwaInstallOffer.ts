import { useEffect, useState, useSyncExternalStore } from 'react'
import {
  getInstallOption,
  observeInstallActivity,
  recordInstallActivity,
  subscribeToInstallOption,
} from '../lib/pwaInstall'

export function usePwaInstallOffer(eligiblePage: boolean) {
  const option = useSyncExternalStore(subscribeToInstallOption, getInstallOption)
  const [offered, setOffered] = useState(false)

  useEffect(() => {
    if (!option || !eligiblePage || offered) return
    return observeInstallActivity((elapsedMs, canOffer) => {
      if (getInstallOption() && recordInstallActivity(elapsedMs, canOffer)) setOffered(true)
    })
  }, [eligiblePage, offered, option])

  return { option: offered ? option : null, dismiss: () => setOffered(false) }
}
