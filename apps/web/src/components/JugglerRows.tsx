import { Box, Text } from '@mantine/core'
import { Fragment } from 'react'

/** Names juggler j as passers do: A for the first. */
const jugglerLetter = (j: number) => String.fromCharCode(65 + j)

/**
 * A passing pattern as passers write it: a row per juggler under its
 * letter, a column per beat, a pass followed by its catcher's letter (3B).
 * The rows come from the analysis (`SiteswapInfo.rows`); for the pattern
 * itself as a link, use `SiteswapLink`.
 */
export function JugglerRows({ rows }: { rows: readonly (readonly string[])[] }) {
  const beats = Math.max(...rows.map((row) => row.length))
  return (
    <Box
      ff="monospace"
      fz="sm"
      style={{
        display: 'grid',
        gridTemplateColumns: `auto repeat(${beats}, auto)`,
        columnGap: '1ch',
        justifyContent: 'start',
      }}
    >
      {rows.map((row, j) => (
        <Fragment key={j}>
          <Text span inherit c="dimmed">
            {jugglerLetter(j)}
          </Text>
          {row.map((th, i) => (
            <Text key={i} span inherit>
              {th}
            </Text>
          ))}
        </Fragment>
      ))}
    </Box>
  )
}
