import { Anchor, Group, Title } from '@mantine/core'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

const faviconUrl = `${import.meta.env.BASE_URL}favicon.svg`

/**
 * The logo and name in the app's header, the way home. `compact` leaves
 * only the logo on a phone.
 */
export function HeaderBrand({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation()
  return (
    <Anchor component={Link} to="/" c="inherit" underline="never" aria-label={t('common.goJuggle')}>
      <Group gap="xs" wrap="nowrap">
        {/* The link's own label names it, wherever the title is hidden. */}
        <img src={faviconUrl} alt="" width={24} height={24} />
        <Title order={3} visibleFrom={compact ? 'sm' : undefined}>
          {t('common.goJuggle')}
        </Title>
      </Group>
    </Anchor>
  )
}
