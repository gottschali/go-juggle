import { useState } from 'react'
import { useDetectedSiteswap } from './useDetectedSiteswap'

interface TrickAutofillFields {
  name: string
  siteswap: string
  setName: (name: string) => void
  setSiteswap: (siteswap: string) => void
}

/**
 * Keeps a trick form's name and siteswap filling each other in:
 *
 * - a siteswap with a canonical name ("5 ball cascade" for 5) fills an
 *   empty name with it;
 * - a name that is itself a valid siteswap ("531") fills an empty
 *   siteswap with its canonical rotation ("441" for "144").
 *
 * A field the hook filled in follows the other as it changes; once the
 * user edits (or clears) it, it's theirs and left alone.
 */
export function useTrickAutofill({ name, siteswap, setName, setSiteswap }: TrickAutofillFields) {
  const fromSiteswap = useDetectedSiteswap(siteswap)
  const fromName = useDetectedSiteswap(name)
  // What the hook last filled into each field, or null if it hasn't.
  const [filledName, setFilledName] = useState<string | null>(null)
  const [filledSiteswap, setFilledSiteswap] = useState<string | null>(null)

  const nameIsOurs = filledName === null ? name === '' : name === filledName
  const siteswapIsOurs = filledSiteswap === null ? siteswap === '' : siteswap === filledSiteswap

  // The name from the siteswap.
  if (siteswap.trim() === '' || siteswap === filledSiteswap) {
    // No siteswap of the user's own: take back a name we filled in, and
    // start over (a form cleared after saving lands here too).
    if (filledName !== null && siteswap.trim() === '') {
      if (name === filledName && name !== '') setName('')
      setFilledName(null)
    }
  } else if (nameIsOurs && fromSiteswap.settled) {
    const canonical = fromSiteswap.info?.name ?? ''
    if (canonical !== name) {
      setFilledName(canonical)
      setName(canonical)
    }
  }

  // The siteswap from the name.
  if (name.trim() === '' || name === filledName) {
    if (filledSiteswap !== null && name.trim() === '') {
      if (siteswap === filledSiteswap && siteswap !== '') setSiteswap('')
      setFilledSiteswap(null)
    }
  } else if (siteswapIsOurs && fromName.settled) {
    const pattern = fromName.info ? fromName.info.normalized || name.trim() : ''
    if (pattern !== siteswap) {
      setFilledSiteswap(pattern)
      setSiteswap(pattern)
    }
  }
}
