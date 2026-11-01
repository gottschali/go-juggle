import { Button, Group } from '@mantine/core'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { PlayIcon } from '../../icons'
import { SiteswapPatternInput } from '../SiteswapPatternInput'

/**
 * A siteswap to type and play at once: opens the Siteswap Game's pattern mode
 * on it, so the first thing a visitor does is juggle one.
 */
export function PlayPattern() {
  const navigate = useNavigate()
  const [pattern, setPattern] = useState('531')
  const play = () => {
    const search = pattern.trim() ? `?pattern=${encodeURIComponent(pattern.trim())}` : ''
    navigate(`/apps/game/pattern${search}`)
  }
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        play()
      }}
    >
      <Group align="flex-end" gap="sm" wrap="nowrap" maw={420}>
        <div style={{ flex: 1 }}>
          <SiteswapPatternInput label="Try a siteswap" value={pattern} onChange={setPattern} />
        </div>
        <Button type="submit" size="md" leftSection={<PlayIcon />} mb={1}>
          Play
        </Button>
      </Group>
    </form>
  )
}
