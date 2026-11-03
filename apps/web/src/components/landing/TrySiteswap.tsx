import { Box, Button, Group } from '@mantine/core'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { PlayIcon, SiteswapInfoIcon } from '../../icons'
import { siteswapInfoHref } from '../../lib/routes'
import { SiteswapPatternInput } from '../SiteswapPatternInput'

/**
 * The start page's way in: a siteswap to type, which opens its Siteswap Info
 * page, and a Play button beside it that opens the Siteswap Game.
 */
export function TrySiteswap() {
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
            <SiteswapPatternInput label="Try a siteswap" value={pattern} onChange={setPattern} />
          </Box>
          <Button type="submit" size="md" leftSection={<SiteswapInfoIcon />} mb={1}>
            Info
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
          Play
        </Button>
      </Group>
    </form>
  )
}
