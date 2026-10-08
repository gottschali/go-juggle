import { Alert } from '@mantine/core'
import { useEffect, useRef, useState } from 'react'
import type { Jif } from '../lib/jif'
import { invalidColor } from '../colors'

interface PassistWidgetInstance {
  $destroy: () => void
}

type PassistWidgetCtor = new (opts: {
  target: HTMLElement
  props: { jif: Jif }
}) => PassistWidgetInstance

interface PassistWidgetProps {
  /** URL of the standalone widget ES module, e.g. animation-widget-standalone.mjs. */
  moduleUrl: string
  jif: Jif
  height?: number
}

/**
 * Mounts a passist standalone widget (Svelte component instantiated
 * imperatively, per passist.org/api/*-widget-demo.html) into a div. The
 * widget module has no handling for a `highLevelDescription`-only JIF (it
 * renders an empty scene) -- callers must pass a fully expanded JIF, e.g.
 * via lib/jif.ts's vanillaSiteswapToJif.
 */
export function PassistWidget({ moduleUrl, jif, height = 320 }: PassistWidgetProps) {
  const targetRef = useRef<HTMLDivElement>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const target = targetRef.current
    if (!target) return
    let instance: PassistWidgetInstance | null = null
    let cancelled = false

    import(/* @vite-ignore */ moduleUrl)
      .then((mod) => {
        if (cancelled) return
        const Widget = mod.default as PassistWidgetCtor
        instance = new Widget({ target, props: { jif } })
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load widget')
      })

    return () => {
      cancelled = true
      instance?.$destroy()
      if (target) target.innerHTML = ''
    }
  }, [moduleUrl, jif])

  if (error) {
    return (
      <Alert color={invalidColor} title="Could not render this pattern">
        {error}
      </Alert>
    )
  }

  return <div ref={targetRef} style={{ width: '100%', height }} />
}
