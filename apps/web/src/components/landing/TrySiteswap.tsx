import { Box, Button, Group } from '@mantine/core'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { PlayIcon, SiteswapInfoIcon } from '../../icons'
import { siteswapInfoHref } from '../../lib/routes'
import { SiteswapPatternInput } from '../SiteswapPatternInput'
import { useTranslation } from 'react-i18next'

/**
 * The start page's way in: a siteswap to type, which opens its Siteswap Info
 * page, and a Play button beside it that opens the Siteswap Game.
 */
export function TrySiteswap() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [pattern, setPattern] = useState('531')
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        const trimmed = pattern.trim()
        navigate(trimmed ? siteswapInfoHref(trimmed) : '/apps/info')
      }}
    >
      {/* On a phone Play goes below, leaving the input its room. */}
      <Group align="flex-end" gap="sm" maw={480}>
        <Group align="flex-end" gap="sm" wrap="nowrap" flex={1} miw={240}>
          <Box flex={1}>
            <SiteswapPatternInput
              label={t('ui.tryASiteswap', 'Try a siteswap')}
              value={pattern}
              onChange={setPattern}
            />
          </Box>
          <Button type="submit" size="md" leftSection={<SiteswapInfoIcon />} mb={1}>
            {t('shared.info', 'Info')}
          </Button>
        </Group>
        <Button
          component={Link}
          to="/apps/game"
          size="md"
          variant="light"
          leftSection={<PlayIcon />}
          mb={1}
        >
          {t('shared.play', 'Play')}
        </Button>
      </Group>
    </form>
  )
}
