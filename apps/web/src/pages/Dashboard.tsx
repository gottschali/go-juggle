import {
  ActionIcon,
  Anchor,
  Button,
  Container,
  Group,
  Paper,
  Progress,
  Stack,
  Text,
  Title,
  VisuallyHidden,
} from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { lazy, useEffect, useMemo, useRef, useState, type ComponentType } from 'react'
import { Link } from 'react-router-dom'
import { JugglingLoaderSuspense } from '../components/JugglingLoader'
import { MiniAppCard } from '../components/MiniAppCard'
import { PlaceholderPanel } from '../components/PlaceholderPanel'
import { PracticeActivity } from '../components/PracticeActivity'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { CardDownIcon, CardUpIcon, GoalIcon, PracticeLogIcon, TrickListsIcon } from '../icons'
import { apps } from '../appRegistry'
import { openGoalColor } from '../colors'
import { goalSummary, sortGoals } from '../lib/goals'
import { trickHref } from '../lib/routes'
import { goalQueries } from '../api/goals'

/** How many open goals the dashboard shows, closest to done first. */
const CLOSEST_GOALS = 3

/** The open goals nearest to done, to pick what to practice next. */
function ClosestGoals() {
  const goalsQuery = useQuery(goalQueries.list())
  const open = sortGoals(goalsQuery.data ?? [], 'progress')
    .filter((g) => !g.achieved)
    .slice(0, CLOSEST_GOALS)
  if (open.length === 0) return null
  return (
    <Paper p="md" radius="md">
      <Stack gap="xs">
        <Group justify="space-between">
          <Group gap={6}>
            <GoalIcon size={16} />
            <Text fw={500}>Closest goals</Text>
          </Group>
          <Anchor component={Link} to="/profile?tab=goals" size="xs">
            All goals
          </Anchor>
        </Group>
        {open.map((g) => (
          <Stack key={g.id} gap={2}>
            <Group justify="space-between" wrap="nowrap">
              <Text size="sm" truncate>
                <Anchor component={Link} to={trickHref(g.trickId)} inherit>
                  {g.trick.name ?? g.trick.siteswap ?? 'Trick'}
                </Anchor>{' '}
                <Text span c="dimmed" inherit>
                  {goalSummary(g)}
                </Text>
              </Text>
              <Text size="xs" c="dimmed">
                {Math.round(g.progress * 100)}%
              </Text>
            </Group>
            <Progress value={g.progress * 100} size="xs" color={openGoalColor} />
          </Stack>
        ))}
      </Stack>
    </Paper>
  )
}

/**
 * The signed-in user's practice, first thing on the dashboard: the streak
 * and activity calendar, the goals closest to done, and the way to log.
 */
function YourPractice() {
  return (
    <Stack gap="sm">
      <Group justify="space-between">
        <Title order={3}>Your practice</Title>
        <Group gap="xs">
          <Button
            component={Link}
            to="/apps/practice-log"
            size="xs"
            leftSection={<PracticeLogIcon size={14} />}
          >
            Log practice
          </Button>
          <Button
            component={Link}
            to="/apps/lists"
            size="xs"
            variant="light"
            leftSection={<TrickListsIcon size={14} />}
          >
            Trick lists
          </Button>
        </Group>
      </Group>
      <PracticeActivity />
      <ClosestGoals />
    </Stack>
  )
}

interface DashboardCard {
  id: string
  title: string
  description: string
  status?: string
  // Route to the standalone mini app, if any (the "more" placeholder has none).
  to?: string
  Panel: ComponentType
}

// Cards are driven by the shared app registry, plus a dashboard-only placeholder.
const dashboardCards: DashboardCard[] = [
  ...apps.map((app) => ({
    id: app.id,
    title: app.label,
    description: app.description,
    status: app.status,
    to: app.to,
    Panel: lazy(app.loadPanel ?? app.load!),
  })),
  {
    id: 'more',
    title: 'More coming',
    description: 'More mini apps are in the works...',
    Panel: () => <PlaceholderPanel status="Stay tuned." />,
  },
]

/** How far ahead of the viewport a card's panel starts loading. */
const PANEL_PRELOAD_MARGIN = '200px'

/**
 * A card's panel, mounted the first time the card comes near the viewport.
 * Every panel is its own chunk, so mounting all of them at once would pull
 * the whole app down on the dashboard; this way a visitor fetches the tools
 * they actually scroll to.
 */
function DeferredPanel({ Panel }: { Panel: ComponentType }) {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const element = ref.current
    // No observer (older browsers, jsdom): show everything, as before.
    if (!element || typeof IntersectionObserver === 'undefined') {
      setVisible(true)
      return
    }
    const observer: IntersectionObserver = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        setVisible(true)
        // Nothing to watch for anymore: the panel stays mounted.
        observer.disconnect()
      },
      { rootMargin: PANEL_PRELOAD_MARGIN },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return (
    <div ref={ref}>
      {visible ? (
        <JugglingLoaderSuspense message="Loading...">
          <Panel />
        </JugglingLoaderSuspense>
      ) : null}
    </div>
  )
}

const dashboardOrderStorageKey = 'go-juggle-dashboard-order'
const defaultDashboardOrder = dashboardCards.map((card) => card.id)

const loadDashboardOrder = () => {
  if (typeof window === 'undefined') {
    return defaultDashboardOrder
  }

  const stored = window.localStorage.getItem(dashboardOrderStorageKey)
  if (!stored) {
    return defaultDashboardOrder
  }

  try {
    const parsed = JSON.parse(stored)
    if (!Array.isArray(parsed)) {
      return defaultDashboardOrder
    }
    const filtered = parsed.filter((id) => defaultDashboardOrder.includes(id))
    const missing = defaultDashboardOrder.filter((id) => !filtered.includes(id))
    return [...filtered, ...missing]
  } catch {
    return defaultDashboardOrder
  }
}

export function Dashboard() {
  const signedIn = Boolean(useCurrentUser().data)
  const [cardOrder, setCardOrder] = useState(loadDashboardOrder)
  const cardsById = useMemo(() => new Map(dashboardCards.map((card) => [card.id, card])), [])

  useEffect(() => {
    if (typeof window === 'undefined') {
      return
    }
    window.localStorage.setItem(dashboardOrderStorageKey, JSON.stringify(cardOrder))
  }, [cardOrder])

  const moveCard = (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction
    if (nextIndex < 0 || nextIndex >= cardOrder.length) {
      return
    }

    setCardOrder((current) => {
      const next = [...current]
      const [moved] = next.splice(index, 1)
      next.splice(nextIndex, 0, moved)
      return next
    })
  }

  return (
    <Container size="lg">
      <Stack gap="lg">
        {signedIn ? <YourPractice /> : null}

        <div>
          <Title order={signedIn ? 3 : 2}>{signedIn ? 'Mini apps' : 'Go Juggle Playground'}</Title>
          <Text c="dimmed" size="sm">
            A collection of mini apps for exploring{' '}
            <a href="https://en.wikipedia.org/wiki/Siteswap">Siteswaps</a> and the mathematics of
            juggling. Work In Progress.
          </Text>
        </div>

        {cardOrder.map((cardId, index) => {
          const card = cardsById.get(cardId)
          if (!card) {
            return null
          }

          const title = card.title

          return (
            <MiniAppCard
              key={card.id}
              title={title}
              description={card.description}
              actionTo={card.to}
              status={card.status}
              headerActions={
                <Group gap={4}>
                  {index > 0 && (
                    <ActionIcon
                      size="sm"
                      aria-label={`Move ${title} up`}
                      onClick={() => moveCard(index, -1)}
                    >
                      <CardUpIcon size={8} />
                      <VisuallyHidden>Move up</VisuallyHidden>
                    </ActionIcon>
                  )}
                  {index < cardOrder.length - 1 && (
                    <ActionIcon
                      size="sm"
                      aria-label={`Move ${title} down`}
                      onClick={() => moveCard(index, 1)}
                    >
                      <CardDownIcon size={8} />
                      <VisuallyHidden>Move down</VisuallyHidden>
                    </ActionIcon>
                  )}
                </Group>
              }
            >
              <DeferredPanel Panel={card.Panel} />
            </MiniAppCard>
          )
        })}
      </Stack>
    </Container>
  )
}
