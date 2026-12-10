import {
  Badge,
  Button,
  Code,
  Container,
  Group,
  Loader,
  Paper,
  Stack,
  Text,
  Title,
} from '@mantine/core'
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { siteswapToolsOverview } from '../appRegistry'
import { neutralColor } from '../colors'
import { DroppedBalls } from '../components/DroppedBalls'
import { ErrorReport } from '../components/ErrorReport'
import { BackIcon, DashboardIcon } from '../icons'
import { updateForMissingPage } from '../lib/appUpdate'

/**
 * A URL no route matches, inside the app's header and navigation so the
 * way on is right there: the address that was asked for, links home and
 * to the tools, and a broken link to report. A crash is JugglingErrorPage.
 */
export default function NotFoundPage() {
  const { pathname, search, hash, key } = useLocation()
  const navigate = useNavigate()
  const path = `${pathname}${search}${hash}`
  // The page may be newer than this version of the app: switch to a newer one if there is one.
  const [updating, setUpdating] = useState(false)
  useEffect(() => {
    let active = true
    void updateForMissingPage(pathname).then((switching) => {
      if (active && switching) setUpdating(true)
    })
    return () => {
      active = false
    }
  }, [pathname])
  if (updating) {
    return (
      <Container size="sm" py="xl">
        <Stack align="center" gap="md">
          <Loader />
          <Text c="dimmed" ta="center">
            Loading the newest version of Go Juggle...
          </Text>
        </Stack>
      </Container>
    )
  }
  return (
    <Container size="sm" py="xl">
      <Stack align="center" gap="lg">
        <DroppedBalls />
        <Stack align="center" gap="xs">
          <Badge color={neutralColor}>404</Badge>
          <Title order={1} size="h2" ta="center">
            Page not found
          </Title>
          <Text c="dimmed" ta="center" maw={440}>
            Nothing lives at <Code>{path}</Code>. The link may be old, or the address mistyped.
          </Text>
        </Stack>
        <Group justify="center">
          {/* Only when the app itself led here: the first page of the visit has no "back" in it. */}
          {key !== 'default' ? (
            <Button
              variant="default"
              leftSection={<BackIcon size={18} />}
              onClick={() => navigate(-1)}
            >
              Back
            </Button>
          ) : null}
          <Button component={Link} to="/" leftSection={<DashboardIcon size={18} />}>
            Home
          </Button>
          <Button
            component={Link}
            to={siteswapToolsOverview.to}
            variant="default"
            leftSection={<siteswapToolsOverview.Icon size={18} />}
          >
            {siteswapToolsOverview.label}
          </Button>
        </Group>
        <Paper p="md" w="100%">
          <Text size="sm" mb="sm">
            Followed a link here from Go Juggle itself? Then it's ours to fix: let us know.
          </Text>
          <ErrorReport
            subject={`Go Juggle: page not found (${pathname})`.slice(0, 120)}
            details={`404 Not Found: ${path}`}
          />
        </Paper>
      </Stack>
    </Container>
  )
}
