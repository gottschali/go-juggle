import { Stack, Text } from '@mantine/core'
import { Suspense, type ReactNode } from 'react'
import classes from './JugglingLoader.module.css'
import { loaderBallColors, themeVar } from '../colors'

interface JugglingLoaderProps {
  message: string
}

export function JugglingLoader({ message }: JugglingLoaderProps) {
  return (
    <Stack gap={6} align="center">
      <div className={classes.spinner} aria-hidden="true">
        <svg viewBox="0,0 10,10" width="100%" height="100%">
          <path className={classes.track} />
          <circle
            r="0.5"
            className={classes.ball}
            style={{ animationDelay: '-1s', fill: themeVar(loaderBallColors[0]) }}
          />
          <circle
            r="0.5"
            className={classes.ball}
            style={{ animationDelay: '-2s', fill: themeVar(loaderBallColors[1]) }}
          />
          <circle
            r="0.5"
            className={classes.ball}
            style={{ animationDelay: '-3s', fill: themeVar(loaderBallColors[2]) }}
          />
        </svg>
      </div>
      <Text size="sm">{message}</Text>
    </Stack>
  )
}

interface JugglingLoaderSuspenseProps {
  message: string
  children: ReactNode
}

export function JugglingLoaderSuspense({ message, children }: JugglingLoaderSuspenseProps) {
  return (
    <Suspense fallback={<JugglingLoader message={message} />}>
      {children}
    </Suspense>
  )
}
