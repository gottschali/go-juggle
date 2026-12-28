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
import { useReducedMotion, useTimeout, useUncontrolled, useWindowEvent } from '@mantine/hooks'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { lazy, Suspense, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Link } from 'react-router-dom'
import { addCommunityTrick, copyTrick, trickLabel, trickQueries } from '../api/tricks'
import type { ListEntry, Trick } from '../api/types'
import { likeColor } from '../colors'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { NextIcon, PreviousIcon, SaveTrickIcon, SwipeViewIcon } from '../icons'
import { invalidateTrickLibrary } from '../lib/invalidate'
import { isImageUrl, isOnWhite } from '../lib/media'
import { shownWith } from '../lib/animatorSettings'
import type { PropKind } from '../lib/props'
import { trickHref } from '../lib/routes'
import { isDragging, swipeAction, type SwipeAction } from '../lib/swipe'
import { uuidv7 } from '../lib/uuid'
import { SaveToListMenu } from './SaveToListMenu'
import { BetaMark } from './ExperimentalRibbon'
import mediaClasses from './TrickMedia.module.css'
import classes from './TrickSwipeView.module.css'
import { useTranslation } from 'react-i18next'
import { MAX_DIFFICULTY } from '../lib/trickFilter'
import i18next from 'i18next'
import { failedText } from '../lib/translationText'

// The 3D animator is its own chunk, loaded once a card shows a trick without a GIF.
const TrickAnimatorStage = lazy(() => import('./TrickAnimatorStage'))

/** The widest the cards get, on a wide screen. */
const MAX_WIDTH = 520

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
      errorTitle: failedText('save', i18next.t('tricks.theTrick')),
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
 * fails to load) its pattern in the 3D animator.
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
          t('tricks.swipe.labelAnimated', {
            trickLabel: trickLabel(trick),
          })
        }
        fit="contain"
        h="100%"
        draggable={false}
        className={isOnWhite(media.url) ? mediaClasses.onWhite : undefined}
        onError={() => setFailed(media.url)}
      />
    )
  }
  if (!trick.siteswap) return null
  return (
    <Suspense fallback={null}>
      <TrickAnimatorStage trick={trick} pattern={trick.siteswap} />
    </Suspense>
  )
}

/** What the view swipes through: a list's items, or plain tricks (the library's). */
type SwipeItem = Pick<ListEntry, 'trick' | 'note'>

/** Where the view is: a trick's id, or one of these. An unknown id is the first card. */
export const FIRST_CARD = 'first'
const END_CARD = 'end'

/** A trick on the list, as opposed to a note between the tricks. */
type TrickEntry = SwipeItem & { trick: Trick }
const isTrickEntry = (e: SwipeItem): e is TrickEntry => e.trick !== undefined

/**
 * One trick, as the card on top of the pile: its animation filling the
 * card, where it is in the pile in a corner, and over the animation's foot
 * what it is and what the list says about it.
 */
function TrickSwipeCard({
  entry,
  listId,
  listProp,
  position,
}: {
  entry: TrickEntry
  listId?: string
  listProp?: PropKind
  /** Where the card is in the pile: "3 of 50". */
  position: string
}) {
  const { t } = useTranslation()
  const { trick } = entry
  const facts = [
    trick.props != null ? t('common.countProps', { count: trick.props }) : null,
    trick.difficulty != null
      ? t('common.difficultyNM', {
          n: trick.difficulty,
          m: MAX_DIFFICULTY,
        })
      : null,
  ].filter(Boolean)
  return (
    <>
      <Box className={classes.media}>
        <TrickMedia trick={shownWith(trick, listProp)} listId={listId} />
      </Box>
      <Text size="sm" c="dimmed" className={classes.position}>
        {position}
      </Text>
      <Stack gap="sm" className={classes.details}>
        {/* The name opens the trick: a tap or drag elsewhere on the card is a swipe. */}
        <Title order={2} size="h3">
          <Anchor
            component={Link}
            to={trickHref(trick.id, listId, trick.prop ? undefined : listProp)}
            inherit
            c="inherit"
          >
            {trickLabel(trick, listProp)}
          </Anchor>
        </Title>
        <Group gap="xs">
          {trick.siteswap && trick.siteswap !== trickLabel(trick, listProp) ? (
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
      </Stack>
    </>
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
        {count === 0 ? t('common.listEmpty') : t('tricks.swipe.thatsCountTricks', { count: count })}
      </Text>
      <Group gap="xs">
        {count > 0 ? (
          <Button variant="light" onClick={onRestart}>
            {t('common.startOver')}
          </Button>
        ) : null}
        <Button onClick={onClose}>{t('tricks.swipe.backList')}</Button>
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

/** Opens a swipe view (TrickSwipeView) on the tricks a table or a page shows. */
export function SwipeButton({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation()
  return (
    <Button size="xs" variant="light" leftSection={<SwipeViewIcon size={14} />} onClick={onClick}>
      {t('common.swipe')}
    </Button>
  )
}

/**
 * An experiment: a list's tricks (or the library's) as full-screen cards,
 * one at a time, for flicking through. Swipe left for the next trick, right
 * for the one before, and up (or the heart) to save it to the library. The
 * arrow keys do the same on a keyboard. A list's page and the trick library
 * offer it as "Swipe"; for working with the tricks (reorder, goals, batch
 * actions) the page's own layout is the place.
 */
export function TrickSwipeView({
  title,
  listId,
  listProp,
  entries,
  card: givenCard,
  onCardChange,
  onClose,
}: {
  /** The list's name, for the header. */
  title: string
  listId?: string
  /** The list's prop, which a trick done with anything is shown with. */
  listProp?: PropKind
  /** The list's items (its notes between the tricks are left out), or tricks. */
  entries: SwipeItem[]
  /**
   * The card shown, for a page that keeps it in the URL: by its trick, as the
   * tricks can change order meanwhile (a save makes one more popular).
   */
  card?: string
  onCardChange?: (card: string) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [card, setCard] = useUncontrolled({
    value: givenCard,
    defaultValue: FIRST_CARD,
    onChange: onCardChange,
  })
  // While the Beta mark's feedback dialog is open, its Escape is the dialog's.
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const [drag, setDrag] = useState<Drag | null>(null)
  const [leaving, setLeaving] = useState<SwipeAction | null>(null)
  const suppressClick = useRef(false)
  const reduceMotion = useReducedMotion()
  const saver = useSaveTrick(listId)

  // The list may lose items under the view (removed in another tab).
  const tricks = entries.filter(isTrickEntry)
  const at =
    card === END_CARD
      ? tricks.length
      : Math.max(
          0,
          tricks.findIndex((e) => e.trick.id === card),
        )
  const entry = tricks[at] as TrickEntry | undefined

  // Not once the view is closed: the page would put the card back in its URL.
  const { start: afterLeaving } = useTimeout((to: string) => {
    setCard(to)
    setLeaving(null)
  }, LEAVE_MS)

  const act = (action: SwipeAction) => {
    if (leaving || !entry) return
    if (action === 'previous' && at === 0) return
    if (action === 'save') saver.save(entry.trick)
    const to = tricks[at + (action === 'previous' ? -1 : 1)]?.trick.id ?? END_CARD
    if (reduceMotion) {
      setCard(to)
      return
    }
    setLeaving(action)
    afterLeaving(to)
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
  const name = entry ? trickLabel(entry.trick, listProp) : ''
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
      {/* a card's shape on a wide screen too, as on a phone */}
      <Stack
        gap="sm"
        flex={1}
        mih={0}
        w="100%"
        maw={MAX_WIDTH}
        mx="auto"
        style={{ overflow: 'hidden' }}
      >
        {/* what the last save did; the count is in the card's corner */}
        <Text size="xs" c="dimmed" role="status" ta="right" truncate>
          {lastSaved ? (
            <>
              {lastSaved.trick.community ? t('common.added') : t('common.copied')}{' '}
              {trickLabel(lastSaved.trick, listProp)}
              {' · '}
              <Anchor
                component={Link}
                to={trickHref(lastSaved.savedId)}
                size="xs"
                underline="always"
              >
                {t('tricks.swipe.open')}
              </Anchor>
            </>
          ) : null}
        </Text>

        <Box flex={1} mih={0} pos="relative">
          {entry ? (
            <Card
              key={entry.trick.id}
              shadow="md"
              radius="lg"
              padding={0}
              h="100%"
              aria-roledescription={t('tricks.swipe.card')}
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
                    {entry.trick.community ? t('common.add') : t('tricks.copyLibrary')}
                  </Text>
                </Group>
              ) : null}
              <TrickSwipeCard
                entry={entry}
                listId={entry.trick.community ? undefined : listId}
                listProp={listProp}
                position={t('tricks.swipe.length', { at: at + 1, length: tricks.length })}
              />
            </Card>
          ) : (
            <EndOfList
              count={tricks.length}
              onRestart={() => setCard(FIRST_CARD)}
              onClose={onClose}
            />
          )}
        </Box>

        {/* how to go on: by swiping on a phone, with the arrow keys from a keyboard */}
        {entry && at === 0 && !lastSaved ? (
          <>
            <Text size="xs" c="dimmed" ta="center" hiddenFrom="sm">
              {t('tricks.swipe.leftNext')}
            </Text>
            <Text size="xs" c="dimmed" ta="center" visibleFrom="sm">
              {t('tricks.swipe.keysNext')}
            </Text>
          </>
        ) : null}

        <Group justify="center" gap="lg" pb="xs">
          <Tooltip label={t('tricks.swipe.previousTrickSwipe')}>
            <ActionIcon
              size={48}
              radius="xl"
              variant="default"
              aria-label={t('common.previousTrick')}
              disabled={!entry || at === 0}
              onClick={() => act('previous')}
            >
              <PreviousIcon size={22} />
            </ActionIcon>
          </Tooltip>
          <Tooltip
            label={
              saved
                ? t('tricks.swipe.library')
                : entry?.trick.community
                  ? t('tricks.swipe.addLibrarySwipe')
                  : t('tricks.swipe.copyLibrarySwipe')
            }
          >
            <ActionIcon
              size={64}
              radius="xl"
              color={likeColor}
              variant={saved ? 'filled' : 'light'}
              aria-label={
                entry?.trick.community
                  ? t('tricks.addNameToLibrary', { name })
                  : t('tricks.swipe.copyNameLibrary', { name })
              }
              aria-pressed={saved}
              disabled={!entry}
              onClick={() => act('save')}
            >
              <SaveTrickIcon size={30} weight={saved ? 'fill' : 'regular'} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label={t('tricks.swipe.nextTrickSwipe')}>
            <ActionIcon
              size={48}
              radius="xl"
              variant="default"
              aria-label={t('common.nextTrick')}
              disabled={!entry}
              onClick={() => act('next')}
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
