import { Stack, Text, useMantineTheme } from '@mantine/core'
import classes from './JugglingLoader.module.css'

interface JugglingLoaderProps {
  message: string
}

export function JugglingLoader({ message }: JugglingLoaderProps) {
  const theme = useMantineTheme()
  const primaryPalette = theme.colors[theme.primaryColor] ?? theme.colors.blue
  const ballColors = [primaryPalette[6], primaryPalette[4], primaryPalette[2]]

  return (
    <Stack gap={6} align="center">
      <div className={classes.loader} aria-hidden="true">
        <span
          className={`${classes.ball} ${classes.ballOne}`}
          style={{ backgroundColor: ballColors[0] }}
        />
        <span
          className={`${classes.ball} ${classes.ballTwo}`}
          style={{ backgroundColor: ballColors[1] }}
        />
        <span
          className={`${classes.ball} ${classes.ballThree}`}
          style={{ backgroundColor: ballColors[2] }}
        />
      </div>
      <Text size="sm">{message}</Text>
    </Stack>
  )
}
