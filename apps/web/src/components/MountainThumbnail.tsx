import { mountainAssetUrl, type MountainEntry } from '../lib/mountainData'

/**
 * A mountain's thumbnail (served by the app, see cmd/mountains), linking
 * to the full picture on Wikimedia Commons. Nothing when it has none.
 */
export function MountainThumbnail({ entry, height }: { entry: MountainEntry; height: number }) {
  if (!entry.image) return null
  const img = (
    <img
      src={mountainAssetUrl(import.meta.env.BASE_URL, entry.image)}
      alt={entry.name}
      loading="lazy"
      style={{
        height,
        maxWidth: height * 1.8,
        objectFit: 'cover',
        borderRadius: 4,
        display: 'block',
      }}
    />
  )
  if (!entry.imagePage) return img
  return (
    <a
      className="no-external-indicator"
      href={entry.imagePage}
      target="_blank"
      rel="noopener noreferrer"
      title={`${entry.name}: the full picture on Wikimedia Commons`}
    >
      {img}
    </a>
  )
}
