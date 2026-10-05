import { useState } from 'react'
import { useDetectedSiteswap } from './useDetectedSiteswap'

interface TrickAutofillFields {
  name: string
  siteswap: string
  setName: (name: string) => void
}

/**
 * Fills a trick form's name with its siteswap's canonical name ("5 ball
 * cascade" for 5) while the user hasn't named the trick themselves. A
 * name the hook filled in follows the siteswap as it changes; once the
 * user edits (or clears) it, it's theirs and left alone.
 */
export function useTrickAutofill({ name, siteswap, setName }: TrickAutofillFields) {
  const detected = useDetectedSiteswap(siteswap)
  // The name this hook last filled in, or null if it hasn't filled one.
  const [filledName, setFilledName] = useState<string | null>(null)

  if (siteswap.trim() === '') {
    // No siteswap, no canonical name: take back a name we filled in, and
    // start over (a form cleared after saving lands here too).
    if (filledName !== null) {
      if (name === filledName && name !== '') setName('')
      setFilledName(null)
    }
    return
  }
  const nameIsOurs = filledName === null ? name === '' : name === filledName
  if (!nameIsOurs || !detected.settled) return
  const canonical = detected.info?.name ?? ''
  if (canonical !== name) {
    setFilledName(canonical)
    setName(canonical)
  }
}
