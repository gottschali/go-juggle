import {
  Anchor,
  Badge,
  Box,
  Button,
  Code,
  Group,
  Image,
  Paper,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
} from '@mantine/core'
import { useReducedMotion } from '@mantine/hooks'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { sharedColor, tagPalette, validColor } from '../../colors'
import { PublicIcon, TrickListsIcon, ValidIcon } from '../../icons'
import {
  exampleActivity,
  exampleGenerated,
  exampleGeneratorHref,
  exampleHeights,
  exampleInfo,
  examplePattern,
} from '../../lib/landingExamples'
import { siteswapInfoHref } from '../../lib/routes'
import { ActivityHeatmap } from '../ActivityHeatmap'
import { PatternPreview } from '../PatternPreview'
import { PracticeStreak } from '../PracticeStreak'
import { SiteswapInfoTable } from '../SiteswapInfoTable'
import { SiteswapLink } from '../SiteswapLink'
import { PreviewCaption } from './LandingSection'
import { StatusMark } from '../StatusMark'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'

/*
 * The landing page's previews: what the tools look like, drawn from the
 * written-out examples in lib/landingExamples rather than by the tools, so
 * none of them loads the wasm module or calls the API.
 */

const exampleTags = {
  warmUp: { name: 'warm-up', color: tagPalette[0] },
  learning: { name: 'learning', color: tagPalette[1] },
  show: { name: 'show', color: tagPalette[2] },
}

const exampleList: {
  name: string
  siteswap?: string
  heights?: number[]
  tags: (typeof exampleTags)[keyof typeof exampleTags][]
}[] = [
  {
    get name() {
      return i18next.t('landing.cascade', 'Cascade')
    },
    siteswap: '3',
    heights: [3],
    tags: [exampleTags.warmUp],
  },
  {
    get name() {
      return i18next.t('landing.reverseCascade', 'Reverse cascade')
    },
    tags: [exampleTags.warmUp],
  },
  { name: '441', siteswap: '441', heights: [4, 4, 1], tags: [] },
  { name: '531', siteswap: '531', heights: exampleHeights, tags: [exampleTags.show] },
  {
    get name() {
      return i18next.t('landing.millsMess', "Mills' Mess")
    },
    tags: [exampleTags.learning, exampleTags.show],
  },
]

/** A trick list, the way the library shows one. */
export function OrganizePreview() {
  const { t } = useTranslation()
  return (
    <Stack gap={4}>
      <Paper p="md" radius="lg">
        <Stack gap="xs">
          <Group gap="xs">
            <TrickListsIcon size={18} />
            <Text fw={600}>{t('landing.ballBasics', '3 ball basics')}</Text>
            <StatusMark icon={PublicIcon} color={sharedColor}>
              {t('shared.public', 'Public')}
            </StatusMark>
          </Group>
          {exampleList.map((trick) => (
            <Group key={trick.name} justify="space-between" wrap="nowrap" gap="xs">
              <Group gap="xs" wrap="nowrap" miw={0}>
                {trick.heights ? (
                  <PatternPreview pattern={trick.siteswap!} heights={trick.heights} size={32} />
                ) : (
                  <Box w={32} />
                )}
                {trick.siteswap ? (
                  <Anchor
                    component={Link}
                    to={siteswapInfoHref(trick.siteswap)}
                    size="sm"
                    c="inherit"
                    truncate
                  >
                    {trick.name}
                  </Anchor>
                ) : (
                  <Text size="sm" truncate>
                    {trick.name}
                  </Text>
                )}
                {trick.siteswap && trick.siteswap !== trick.name ? (
                  <Code>{trick.siteswap}</Code>
                ) : null}
              </Group>
              <Group gap={4} wrap="nowrap">
                {trick.tags.map((tag) => (
                  <Badge key={tag.name} size="xs" color={tag.color}>
                    {tag.name}
                  </Badge>
                ))}
              </Group>
            </Group>
          ))}
        </Stack>
      </Paper>
      <PreviewCaption>
        {t(
          'landing.anExampleListYoursCouldHoldAnyOfYour',
          'An example list. Yours could hold any of your tricks.',
        )}
      </PreviewCaption>
    </Stack>
  )
}

/** The streak and activity calendar, filled with a made-up year. */
export function PracticePreview() {
  const { t } = useTranslation()
  const [end] = useState(() => new Date())
  const [activity] = useState(() => exampleActivity(end))
  return (
    <Stack gap={4}>
      {/* A picture of the calendar: its days open the day's logs, which
          are nobody's here. */}
      <Stack gap="xs" inert>
        <PracticeStreak streak={activity.streak} />
        <Paper p="md" radius="md">
          <ActivityHeatmap days={activity.days} end={end} weeks={26} />
        </Paper>
      </Stack>
      <PreviewCaption>
        {t(
          'landing.exampleDataYoursFillsInAsYouLogPractice',
          'Example data. Yours fills in as you log practice.',
        )}
      </PreviewCaption>
    </Stack>
  )
}

/** Siteswap Info's grid for the example, with an input that opens the real page. */
function InfoPreview() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [pattern, setPattern] = useState(examplePattern)
  return (
    <Stack gap="xs">
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (pattern.trim()) navigate(siteswapInfoHref(pattern.trim()))
        }}
      >
        <Group gap="xs" align="flex-end" wrap="nowrap">
          <TextInput
            label={t('shared.siteswapPattern', 'Siteswap pattern')}
            value={pattern}
            onChange={(event) => setPattern(event.currentTarget.value)}
            style={{ flex: 1 }}
          />
          <Button type="submit">{t('landing.analyze', 'Analyze')}</Button>
        </Group>
      </form>
      <Group gap="xs">
        <Text fw={600}>{exampleInfo.notation}</Text>
        <StatusMark icon={ValidIcon} color={validColor}>
          {t('shared.valid', 'Valid')}
        </StatusMark>
      </Group>
      <SiteswapInfoTable info={exampleInfo} />
    </Stack>
  )
}

/** A few of the generator's results, with the throws into and out of an excited pattern. */
function GeneratePreview() {
  const { t } = useTranslation()
  return (
    <Stack gap="xs">
      <Text size="sm" c="dimmed">
        {t(
          'landing.aFewPatternsFor3BallsWithThrowsUpTo5',
          'A few patterns for 3 balls with throws up to 5:',
        )}
      </Text>
      {exampleGenerated.map(({ notation, entry, exit }) => (
        <Group key={notation} gap="xs">
          {entry ? (
            <Text size="sm" c="dimmed" ff="monospace">
              {entry}
            </Text>
          ) : null}
          <SiteswapLink pattern={notation} />
          {exit ? (
            <Text size="sm" c="dimmed" ff="monospace">
              {exit}
            </Text>
          ) : null}
        </Group>
      ))}
      <Anchor component={Link} to={exampleGeneratorHref} size="sm">
        {t('landing.generateMore', 'Generate more')}
      </Anchor>
    </Stack>
  )
}

/** The example, animated. */
function AnimatePreview() {
  const { t } = useTranslation()
  return (
    <Stack align="center" gap="xs">
      <PatternPreview pattern={examplePattern} heights={exampleHeights} size={220} />
      <Anchor component={Link} to={siteswapInfoHref(examplePattern)} size="sm">
        {t('landing.animateAnyPattern2', 'Animate any pattern')}
      </Anchor>
    </Stack>
  )
}

/**
 * The example's path through the 3-ball state graph: a screenshot of the
 * Siteswap Info page's full graph, in both color schemes, rather than d3.
 */
function GraphPreview() {
  const { t } = useTranslation()
  const graphUrl = (scheme: 'light' | 'dark') =>
    `${import.meta.env.BASE_URL.replace(/\/?$/, '/')}landing/state-graph-531-${scheme}.webp`
  const alt = t(
    'landing.theStateGraphOf3BallsWithThrowsUpTo5With',
    'The state graph of 3 balls with throws up to 5, with the path of 531 highlighted',
  )
  return (
    <Stack gap="xs" align="center">
      {/* The screenshots' own size, so the space is held while they load. */}
      <Image
        src={graphUrl('light')}
        alt={alt}
        radius="md"
        width={800}
        height={529}
        h="auto"
        darkHidden
      />
      <Image
        src={graphUrl('dark')}
        alt={alt}
        radius="md"
        width={800}
        height={529}
        h="auto"
        lightHidden
      />
      <Anchor component={Link} to="/apps/graph?props=3&height=5" size="sm">
        {t('landing.exploreTheGraph', 'Explore the graph')}
      </Anchor>
    </Stack>
  )
}

const learnPreviews: { value: string; label: string; content: () => ReactNode }[] = [
  {
    value: 'info',
    get label() {
      return i18next.t('shared.info', 'Info')
    },
    content: () => <InfoPreview />,
  },
  {
    value: 'generate',
    get label() {
      return i18next.t('landing.generate', 'Generate')
    },
    content: () => <GeneratePreview />,
  },
  {
    value: 'animate',
    get label() {
      return i18next.t('shared.animate', 'Animate')
    },
    content: () => <AnimatePreview />,
  },
  {
    value: 'graph',
    get label() {
      return i18next.t('shared.graph', 'Graph')
    },
    content: () => <GraphPreview />,
  },
]

/** How long each of the siteswap previews shows before the next. */
const ADVANCE_MS = 6000

/**
 * The siteswap tools, one preview at a time, all on the same example. They
 * take turns by themselves until the visitor picks one or points at them,
 * and not at all for reduced motion.
 */
export function LearnPreview() {
  const { t } = useTranslation()
  const reducedMotion = useReducedMotion()
  const [current, setCurrent] = useState(learnPreviews[0].value)
  const [picked, setPicked] = useState(false)
  const [hovered, setHovered] = useState(false)
  const advancing = !reducedMotion && !picked && !hovered

  useEffect(() => {
    if (!advancing) return
    const timer = setInterval(() => {
      setCurrent((value) => {
        const index = learnPreviews.findIndex((p) => p.value === value)
        return learnPreviews[(index + 1) % learnPreviews.length].value
      })
    }, ADVANCE_MS)
    return () => clearInterval(timer)
  }, [advancing])

  const preview = learnPreviews.find((p) => p.value === current) ?? learnPreviews[0]
  return (
    <Stack gap={4}>
      <Paper
        p="md"
        radius="lg"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setPicked(true)}
      >
        <Stack gap="sm">
          <SegmentedControl
            fullWidth
            size="xs"
            value={current}
            onChange={(value) => {
              setCurrent(value)
              setPicked(true)
            }}
            data={learnPreviews.map(({ value, label }) => ({ value, label }))}
            aria-label={t('landing.siteswapToolPreview', 'Siteswap tool preview')}
          />
          <Box mih={340}>{preview.content()}</Box>
        </Stack>
      </Paper>
      <PreviewCaption>
        {t(
          'landing.everyToolOnTheSamePatternExamplePattern',
          'Every tool, on the same pattern: {{examplePattern}}.',
          { examplePattern },
        )}
      </PreviewCaption>
    </Stack>
  )
}
