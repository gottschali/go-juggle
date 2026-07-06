import { useState } from 'react'

// Small heraldry icons served from frontend/public/flags/ (populated by
// `go run ./cmd/fetchflags` and `go run ./cmd/fetchcoats`). Missing files
// simply render nothing, so the assets are optional.

function OptionalImage({ src, alt, size }: { src: string; alt: string; size: number }) {
  const [failed, setFailed] = useState(false)
  if (failed) return null
  return (
    <img
      src={src}
      alt={alt}
      title={alt}
      height={size}
      loading="lazy"
      style={{ maxWidth: size * 1.6, flexShrink: 0, verticalAlign: 'text-bottom' }}
      onError={() => setFailed(true)}
    />
  )
}

/** The flag of a Swiss canton, keyed by its two-letter code (e.g. "BE"). */
export function CantonFlag({ canton, size = 16 }: { canton: string; size?: number }) {
  return (
    <OptionalImage
      src={`${import.meta.env.BASE_URL}flags/cantons/${canton}.svg`}
      alt={canton}
      size={size}
    />
  )
}

/** The coat of arms of the municipality a postal code belongs to, if known. */
export function TownCoat({ plz, size = 18 }: { plz: string; size?: number }) {
  return (
    <OptionalImage
      src={`${import.meta.env.BASE_URL}flags/towns/${plz}.png`}
      alt=""
      size={size}
    />
  )
}
