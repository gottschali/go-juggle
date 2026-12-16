import {
  ActionIcon,
  Anchor,
  Badge,
  Box,
  Button,
  Card,
  Group,
  Image,
  Modal,
  Stack,
  Text,
  Title,
  Tooltip,
} from '@mantine/core'
import { useReducedMotion, useWindowEvent } from '@mantine/hooks'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Link } from 'react-router-dom'
import { addCommunityTrick, copyTrick, trickLabel, trickQueries } from '../api/tricks'
import type { ListEntry, Trick } from '../api/types'
import { likeColor } from '../colors'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { NextIcon, PreviousIcon, SaveTrickIcon } from '../icons'
import { fromTrickAnimation } from '../lib/animatorSettings'
import { invalidateTrickLibrary } from '../lib/invalidate'
import { isImageUrl, isOnWhite } from '../lib/media'
import { trickHref } from '../lib/routes'
import { isDragging, swipeAction, type SwipeAction } from '../lib/swipe'
import { uuidv7 } from '../lib/uuid'
import { PatternPreview } from './PatternPreview'
import { SaveToListMenu } from './SaveToListMenu'
import { BetaMark } from './ExperimentalRibbon'
import mediaClasses from './TrickMedia.module.css'
import classes from './TrickSwipeView.module.css'
import { useTranslation } from 'react-i18next'
import { MAX_DIFFICULTY } from '../lib/trickFilter'
import i18next from 'i18next'

/** How long a card takes to fly off once swiped. */
const LEAVE_MS = 220

/** Where a swiped card flies to: off the side it was pushed to, or off the top when saved. */
const leaveTransform: Record<SwipeAction, string> = {
  next: 'translateX(-120vw) rotate(-18deg)',
  previous: 'translateX(120vw) rotate(18deg)',
  save: 'translateY(-120vh)',
}

/** Saves the community entry or copies a trick shared through the list. */
function useSaveTrick(listId?: string) {
  const queryClient = useQueryClient()
  const loggedIn = Boolean(useCurrentUser().data)
  const library = useQuery({ ...trickQueries.library(), enabled: loggedIn })
  const [savedIds, setSavedIds] = useState<Record<string, string>>({})
  const [lastSaved, setLastSaved] = useState<{ trick: Trick; savedId: string } | null>(null)
  const save = useMutation({
    mutationFn: async (trick: Trick) => {
      if (trick.community) {
        await addCommunityTrick(trick.id)
        return trick.id
      }
      return (await copyTrick(trick.id, uuidv7(), listId)).id
    },
    onSuccess: (savedId, trick) => {
      setSavedIds((ids) => ({ ...ids, [trick.id]: savedId }))
      setLastSaved({ trick, savedId })
      invalidateTrickLibrary(queryClient)
    },
    // Signed out, the first save starts a guest account (lib/session.ts).
    meta: {
      startsGuest: true,
      errorTitle: i18next.t('trick.couldNotSaveTheTrick', 'Could not save the trick'),
    },
  })
  const inLibrary = (trick: Trick) =>
    trick.owned ||
    trick.id in savedIds ||
    (library.data ?? []).some((t) =>
      trick.community ? t.id === trick.id : t.owned && trickLabel(t) === trickLabel(trick),
    )
  return {
    loggedIn,
    inLibrary,
    /** The trick saved last and the library entry it opens. */
    lastSaved,
    save: (trick: Trick) => {
      if (!inLibrary(trick)) save.mutate(trick)
    },
  }
}

/**
 * The trick's GIF or picture, if one of its links is one; else (or when it
 * fails to load) its pattern animated.
 */
function TrickMedia({ trick, listId }: { trick: Trick; listId?: string }) {
  const { t } = useTranslation()
  const linksQuery = useQuery(trickQueries.links(trick.id, listId))
  const [failed, setFailed] = useState<string | null>(null)
  const media = (linksQuery.data ?? []).find((l) => l.kind === 'media' && isImageUrl(l.url))
  if (media && failed !== media.url) {
    return (
      <Image
        src={media.url}
        alt={
          media.label ??
          t('trick.trickLabelAnimated', '{{trickLabel}}, animated', {
            trickLabel: trickLabel(trick),
          })
        }
        fit="contain"
        h={260}
        draggable={false}
        className={isOnWhite(media.url) ? mediaClasses.onWhite : undefined}
        onError={() => setFailed(media.url)}
      />
    )
  }
  if (!trick.siteswap) return null
  return (
    <Group justify="center">
      <PatternPreview
        pattern={trick.siteswap}
        motion={fromTrickAnimation(trick.animation)}
        size={260}
      />
    </Group>
  )
}

/** A trick on the list, as opposed to a note between the tricks. */
type TrickEntry = ListEntry & { trick: Trick }
const isTrickEntry = (e: ListEntry): e is TrickEntry => e.trick !== undefined

/** One trick, as the card on top of the pile: what it is, and what the list says about it. */
function TrickSwipeCard({ entry, listId }: { entry: TrickEntry; listId?: string }) {
  const { t } = useTranslation()
  const { trick } = entry
  const facts = [
    trick.props != null
      ? t('countProps', {
          defaultValue_one: '{{count}} prop',
          defaultValue_other: '{{count}} props',
          count: trick.props,
        })
      : null,
    trick.difficulty != null
      ? t('shared.difficultyNOfM', 'Difficulty {{n}}/{{m}}', {
          n: trick.difficulty,
          m: MAX_DIFFICULTY,
        })
      : null,
  ].filter(Boolean)
  return (
    <Stack gap="sm" justify="center" h="100%">
      <TrickMedia trick={trick} listId={listId} />
      <Title order={2} size="h3">
        {trickLabel(trick)}
      </Title>
      <Group gap="xs">
        {trick.siteswap && trick.siteswap !== trickLabel(trick) ? (
          <Badge variant="outline" size="lg" tt="none">
            {trick.siteswap}
          </Badge>
        ) : null}
        {facts.length > 0 ? (
          <Text size="sm" c="dimmed">
            {facts.join(' · ')}
          </Text>
        ) : null}
      </Group>
      {entry.note ? (
        <Text size="sm" fs="italic" lineClamp={4} style={{ whiteSpace: 'pre-wrap' }}>
          {entry.note}
        </Text>
      ) : null}
      {trick.description ? (
        <Text size="sm" lineClamp={entry.note ? 3 : 6} style={{ whiteSpace: 'pre-wrap' }}>
          {trick.description}
        </Text>
      ) : null}
      <Anchor component={Link} to={trickHref(trick.id, listId)} size="sm">
        {t('trick.openTheTrick', 'Open the trick')}
      </Anchor>
    </Stack>
  )
}

/** After the last card: the way round again, or out. */
function EndOfList({
  count,
  onRestart,
  onClose,
}: {
  count: number
  onRestart: () => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  return (
    <Stack align="center" justify="center" gap="sm" h="100%">
      <Text fw={500}>
        {count === 0
          ? t('shared.thisListIsEmpty', 'This list is empty.')
          : t('thatsAllCountTricks', {
              defaultValue_one: "That's all {{count}} trick.",
              defaultValue_other: "That's all {{count}} tricks.",
              count: count,
            })}
      </Text>
      <Group gap="xs">
        {count > 0 ? (
          <Button variant="light" onClick={onRestart}>
            {t('shared.startOver', 'Start over')}
          </Button>
        ) : null}
        <Button onClick={onClose}>{t('trick.backToTheList', 'Back to the list')}</Button>
      </Group>
    </Stack>
  )
}

interface Drag {
  pointerId: number
  x: number
  y: number
  dx: number
  dy: number
  /** The card's width when the drag began, which sets how far makes a swipe. */
  width: number
  /** Past DRAG_START_PX: the card follows the pointer, and the click it ends in is dropped. */
  moving: boolean
}

/**
 * An experiment: a list's tricks as full-screen cards, one at a time, for
 * flicking through on a phone. Swipe left for the next trick, right for
 * the one before, and up (or the heart) to save it to the library. The
 * arrow keys do the same on a keyboard. The list's page offers it on
 * phones as "Swipe through"; for working with the list (reorder, goals,
 * batch actions) the list's own layout is the place.
 */
export function TrickSwipeView({
  title,
  listId,
  entries,
  onClose,
}: {
  /** The list's name, for the header. */
  title: string
  listId?: string
  /** The list's items; its notes between the tricks are left out. */
  entries: ListEntry[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [index, setIndex] = useState(0)
  // While the Beta mark's feedback dialog is open, its Escape is the dialog's.
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [leaving, setLeaving] = useState<SwipeAction | null>(null)
  const suppressClick = useRef(false)
  const reduceMotion = useReducedMotion()
  const saver = useSaveTrick(listId)

  // The list may lose items under the view (removed in another tab).
  const tricks = entries.filter(isTrickEntry)
  const at = Math.min(index, tricks.length)
  const entry = tricks[at] as TrickEntry | undefined

  const act = (action: SwipeAction) => {
    if (leaving || !entry) return
    if (action === 'previous' && at === 0) return
    if (action === 'save') saver.save(entry.trick)
    const step = action === 'previous' ? -1 : 1
    if (reduceMotion) {
      setIndex(at + step)
      return
    }
    setLeaving(action)
    window.setTimeout(() => {
      setIndex(at + step)
      setLeaving(null)
    }, LEAVE_MS)
  }

  useWindowEvent('keydown', (event) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)
      return
    const action = ({ ArrowLeft: 'previous', ArrowRight: 'next', ArrowUp: 'save' } as const)[
      event.key as 'ArrowLeft' | 'ArrowRight' | 'ArrowUp'
    ]
    if (!action) return
    event.preventDefault()
    act(action)
  })

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || leaving) return
    setDrag({
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      dx: 0,
      dy: 0,
      width: e.currentTarget.offsetWidth,
      moving: false,
    })
  }
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag || drag.pointerId !== e.pointerId) return
    const dx = e.clientX - drag.x
    const dy = e.clientY - drag.y
    if (!drag.moving && !isDragging(dx, dy)) return
    // Only a real drag takes the pointer, so a tap on the card's link stays a tap.
    if (!drag.moving) e.currentTarget.setPointerCapture(e.pointerId)
    setDrag({ ...drag, dx, dy, moving: true })
  }
  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag || drag.pointerId !== e.pointerId) return
    setDrag(null)
    if (!drag.moving) return
    suppressClick.current = true
    const action = swipeAction(drag.dx, drag.dy, drag.width)
    if (action) act(action)
  }

  const pending = drag?.moving ? swipeAction(drag.dx, drag.dy, drag.width) : null
  const transform = leaving
    ? leaveTransform[leaving]
    : drag?.moving
      ? `translate(${drag.dx}px, ${Math.min(drag.dy, 0)}px) rotate(${drag.dx / 24}deg)`
      : undefined
  const saved = entry ? saver.inLibrary(entry.trick) : false
  const name = entry ? trickLabel(entry.trick) : ''
  const { lastSaved } = saver

  return (
    <Modal
      opened
      onClose={onClose}
      closeOnEscape={!feedbackOpen}
      fullScreen
      title={
        <Group gap="xs" wrap="nowrap" miw={0}>
          <Text fw={500} truncate>
            {title}
          </Text>
          <BetaMark onOpenChange={setFeedbackOpen} />
        </Group>
      }
      styles={{
        content: { display: 'flex', flexDirection: 'column' },
        body: { flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 },
      }}
    >
      <Stack gap="sm" flex={1} mih={0} style={{ overflow: 'hidden' }}>
        <Group justify="space-between" gap="xs" wrap="nowrap">
          <Text size="sm" c="dimmed">
            {entry
              ? t('trick.atOfLength', '{{at}} of {{length}}', { at: at + 1, length: tricks.length })
              : ''}
          </Text>
          <Text size="xs" c="dimmed" role="status" truncate>
            {lastSaved ? (
              <>
                {lastSaved.trick.community
                  ? t('shared.added', 'Added')
                  : t('shared.copied', 'Copied')}{' '}
                {trickLabel(lastSaved.trick)}
                {' · '}
                <Anchor
                  component={Link}
                  to={trickHref(lastSaved.savedId)}
                  size="xs"
                  underline="always"
                >
                  {t('trick.open', 'Open')}
                </Anchor>
              </>
            ) : null}
          </Text>
        </Group>

        <Box flex={1} mih={0} pos="relative">
          {entry ? (
            <Card
              key={entry.trick.id}
              shadow="md"
              radius="lg"
              padding="md"
              h="100%"
              aria-roledescription={t('trick.trickCard', 'trick card')}
              aria-label={name}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={() => setDrag(null)}
              onClickCapture={(e) => {
                // The click a drag ends in is not a tap on what it ended over.
                if (!suppressClick.current) return
                suppressClick.current = false
                e.preventDefault()
                e.stopPropagation()
              }}
              style={{
                transform,
                transition: drag?.moving ? 'none' : `transform ${LEAVE_MS}ms ease-out`,
                touchAction: 'none',
                userSelect: 'none',
                overflow: 'hidden',
                cursor: drag?.moving ? 'grabbing' : 'grab',
              }}
            >
              {pending === 'save' ? (
                <Group className={classes.stamp} gap={6} wrap="nowrap" c={likeColor}>
                  <SaveTrickIcon size={22} weight="fill" aria-hidden />
                  <Text fw={800} size="lg" c="inherit">
                    {entry.trick.community
                      ? t('common:add', 'Add')
                      : t('trick.copyToMyLibrary', 'Copy to my library')}
                  </Text>
                </Group>
              ) : null}
              <TrickSwipeCard entry={entry} listId={entry.trick.community ? undefined : listId} />
            </Card>
          ) : (
            <EndOfList count={tricks.length} onRestart={() => setIndex(0)} onClose={onClose} />
          )}
        </Box>

        {entry && at === 0 && !lastSaved ? (
          <Text size="xs" c="dimmed" ta="center">
            {t(
              'trick.swipeLeftForTheNextTrickUpToSaveIt',
              'Swipe left for the next trick, up to save it.',
            )}
          </Text>
        ) : null}

        <Group justify="center" gap="lg" pb="xs">
          <Tooltip label={t('trick.previousTrickOrSwipeRight', 'Previous trick (or swipe right)')}>
            <ActionIcon
              size={48}
              radius="xl"
              variant="default"
              aria-label={t('shared.previousTrick', 'Previous trick')}
              disabled={!entry || at === 0}
              onClick={() => act('shared.previous')}
            >
              <PreviousIcon size={22} />
            </ActionIcon>
          </Tooltip>
          <Tooltip
            label={
              saved
                ? t('trick.inYourLibrary', 'In your library')
                : entry?.trick.community
                  ? t('trick.addToLibraryOrSwipeUp', 'Add to library (or swipe up)')
                  : t('trick.copyToMyLibraryOrSwipeUp', 'Copy to my library (or swipe up)')
            }
          >
            <ActionIcon
              size={64}
              radius="xl"
              color={likeColor}
              variant={saved ? 'filled' : 'light'}
              aria-label={
                entry?.trick.community
                  ? t('trick.addNameToLibrary', 'Add {{name}} to library', { name })
                  : t('trick.copyNameToMyLibrary', 'Copy {{name}} to my library', { name })
              }
              aria-pressed={saved}
              disabled={!entry}
              onClick={() => act('common:save')}
            >
              <SaveTrickIcon size={30} weight={saved ? 'fill' : 'regular'} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label={t('trick.nextTrickOrSwipeLeft', 'Next trick (or swipe left)')}>
            <ActionIcon
              size={48}
              radius="xl"
              variant="default"
              aria-label={t('shared.nextTrick', 'Next trick')}
              disabled={!entry}
              onClick={() => act('common:next')}
            >
              <NextIcon size={22} />
            </ActionIcon>
          </Tooltip>
        </Group>
        {entry && saver.loggedIn ? (
          <Group justify="center">
            <SaveToListMenu trickId={entry.trick.id} />
          </Group>
        ) : null}
      </Stack>
    </Modal>
  )
}
