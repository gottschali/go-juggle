import { mountainAssetUrl, type MountainEntry } from '../lib/mountainData'
import { useTranslation } from 'react-i18next'

// Read once, outside the JSX: jsx-a11y's prop evaluation logs an error on
// an `import.meta` it meets inside an attribute.
const BASE_URL = import.meta.env.BASE_URL

/**
 * A mountain's thumbnail (served by the app, see cmd/mountains), linking
 * to the full picture on Wikimedia Commons. Nothing when it has none.
 */
export function MountainThumbnail({ entry, height }: { entry: MountainEntry; height: number }) {
  const { t } = useTranslation()
  if (!entry.image) return null
  const img = (
    <img
      src={mountainAssetUrl(BASE_URL, entry.image)}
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
      title={t(
        'plz.nameTheFullPictureOnWikimediaCommons',
        '{{name}}: the full picture on Wikimedia Commons',
        { name: entry.name },
      )}
    >
      {img}
    </a>
  )
}
