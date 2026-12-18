import { SiteswapPatternInput } from './SiteswapPatternInput'
import {
  ActionIcon,
  Anchor,
  Button,
  Divider,
  Group,
  Modal,
  ScrollArea,
  Stack,
  Text,
  Textarea,
  TextInput,
  ThemeIcon,
  Title,
  Tooltip,
} from '@mantine/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ErrorAlert } from './ErrorAlert'
import { createTrivia, deleteTrivia, triviaQueries, updateTrivia } from '../api/trivia'
import type { Trivia, TriviaFields } from '../api/types'
import { dangerColor, triviaColor } from '../colors'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { AddIcon, DeleteIcon, EditIcon, TriviaIcon } from '../icons'
import { uuidv7 } from '../lib/uuid'
import { DeleteConfirmModal } from './DeleteConfirmModal'
import { useTranslation } from 'react-i18next'
import { lowercaseFirst } from '../lib/translationText'
import { noun } from '../lib/noun'

/** A path within the app (/apps/plz) rather than a link out. */
const isAppPath = (url: string) => url.startsWith('/') && !url.startsWith('//')

/** A picture the app serves itself; the API only accepts such relative paths. */
const imageUrl = (path: string) => `${import.meta.env.BASE_URL.replace(/\/?$/, '/')}${path}`

function TriviaLink({ url }: { url: string }) {
  const { t } = useTranslation()
  if (isAppPath(url)) {
    return (
      <Anchor component={Link} to={url} size="xs">
        {t('common.more')}
      </Anchor>
    )
  }
  // The app's stylesheet marks it as a link out (index.css).
  return (
    <Anchor href={url} target="_blank" rel="noopener noreferrer nofollow" size="xs">
      {new URL(url).hostname.replace(/^www\./, '')}
    </Anchor>
  )
}

/** The fact's picture, or a lightbulb when it has none; links to the original when known. */
function TriviaBullet({ trivia }: { trivia: Trivia }) {
  const { t } = useTranslation()
  const [failed, setFailed] = useState(false)
  if (!trivia.imagePath || failed) {
    return (
      <ThemeIcon variant="light" color={triviaColor} size={40} radius="xl">
        <TriviaIcon size={22} />
      </ThemeIcon>
    )
  }
  const img = (
    <img
      src={imageUrl(trivia.imagePath)}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      style={{ height: 40, maxWidth: 64, objectFit: 'cover', borderRadius: 4, display: 'block' }}
    />
  )
  if (!trivia.imageSource) return img
  return (
    <a
      className="no-external-indicator"
      href={trivia.imageSource}
      target="_blank"
      rel="noopener noreferrer nofollow"
      title={t('siteswap.trivia.theOriginal')}
    >
      {img}
    </a>
  )
}

const emptyFields = (notation: string): TriviaFields => ({ notation, title: '' })

const fieldsOf = (t: Trivia): TriviaFields => ({
  notation: t.notation,
  title: t.title,
  description: t.description ?? undefined,
  linkUrl: t.linkUrl ?? undefined,
  imagePath: t.imagePath ?? undefined,
  imageCredit: t.imageCredit ?? undefined,
  imageSource: t.imageSource ?? undefined,
})

interface TriviaFormProps {
  /** The fact being edited, or null for a new one. */
  editing: Trivia | null
  notation: string
  onClose: () => void
}

function TriviaForm({ editing, notation, onClose }: TriviaFormProps) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [fields, setFields] = useState<TriviaFields>(() =>
    editing ? fieldsOf(editing) : emptyFields(notation),
  )
  const set = (key: keyof TriviaFields) => (event: { currentTarget: { value: string } }) => {
    const value = event.currentTarget.value
    setFields((f) => ({ ...f, [key]: value }))
  }

  const save = useMutation({
    mutationFn: () => (editing ? updateTrivia(editing.id, fields) : createTrivia(uuidv7(), fields)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: triviaQueries.all() })
      onClose()
    },
    meta: { showsError: true },
  })

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate()
      }}
    >
      <Stack gap="sm">
        <SiteswapPatternInput
          label={t('common.siteswap')}
          value={fields.notation}
          onChange={(notation) => setFields((f) => ({ ...f, notation }))}
          inputProps={{ description: t('siteswap.trivia.patternFactRotation'), required: true }}
        />
        <TextInput
          label={t('common.title')}
          required
          maxLength={200}
          value={fields.title}
          onChange={set('title')}
          data-autofocus
        />
        <Textarea
          label={t('common.description')}
          autosize
          minRows={2}
          maxLength={2000}
          value={fields.description ?? ''}
          onChange={set('description')}
        />
        <TextInput
          label={noun('link', 1, 'title')}
          description={t('siteswap.trivia.httpsAddressPage')}
          value={fields.linkUrl ?? ''}
          onChange={set('linkUrl')}
        />
        <TextInput
          label={t('common.picture')}
          description={t('siteswap.trivia.fileAppServes')}
          value={fields.imagePath ?? ''}
          onChange={set('imagePath')}
        />
        <Group grow wrap="wrap">
          <TextInput
            label={t('siteswap.trivia.pictureCredit')}
            miw={180}
            value={fields.imageCredit ?? ''}
            onChange={set('imageCredit')}
          />
          <TextInput
            label={t('siteswap.trivia.originalPicture')}
            miw={180}
            placeholder="https://"
            value={fields.imageSource ?? ''}
            onChange={set('imageSource')}
          />
        </Group>
        <ErrorAlert error={save.error} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" loading={save.isPending}>
            {editing ? t('common.save') : t('common.add')}
          </Button>
        </Group>
      </Stack>
    </form>
  )
}

interface SiteswapTriviaProps {
  /** A valid siteswap; its rotations' facts are shown too. */
  notation: string
}

/**
 * Fun facts about the pattern at the bottom of its Info page (postal codes
 * and mountain heights that are this siteswap, ...), after a divider.
 * Hidden when there are none, except for admins, who add and edit them
 * here.
 */
export function SiteswapTrivia({ notation }: SiteswapTriviaProps) {
  const { t } = useTranslation()
  const isAdmin = Boolean(useCurrentUser().data?.isAdmin)
  const queryClient = useQueryClient()
  const query = useQuery(triviaQueries.forPattern(notation))
  // undefined: no form; null: a new fact; a Trivia: editing it.
  const [form, setForm] = useState<Trivia | null | undefined>(undefined)
  const [deleting, setDeleting] = useState<Trivia | null>(null)

  const trivia = query.data ?? []
  if (trivia.length === 0 && !isAdmin) return null

  return (
    <>
      <Divider />
      <Stack gap="xs">
        <Group justify="space-between" align="center">
          <Title order={5}>{t('siteswap.trivia.trivia')}</Title>
          {isAdmin ? (
            <Button
              size="xs"
              variant="subtle"
              leftSection={<AddIcon size={14} />}
              onClick={() => setForm(null)}
            >
              {t('siteswap.trivia.addTrivia')}
            </Button>
          ) : null}
        </Group>
        {trivia.length === 0 ? (
          <Text size="sm" c="dimmed">
            {t('siteswap.trivia.noTriviaPattern')}
          </Text>
        ) : null}
        <Stack gap="sm" component="ul" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {trivia.map((item) => (
            <Group key={item.id} component="li" gap="sm" wrap="nowrap" align="flex-start">
              <TriviaBullet trivia={item} />
              <Stack gap={2} style={{ flex: 1, minWidth: 0 }}>
                <Text size="sm" fw={500}>
                  {item.title}
                </Text>
                {item.description ? (
                  <Text size="sm" c="dimmed" style={{ whiteSpace: 'pre-line' }}>
                    {item.description}
                  </Text>
                ) : null}
                {item.linkUrl || item.imageCredit ? (
                  <Group gap="xs">
                    {item.linkUrl ? <TriviaLink url={item.linkUrl} /> : null}
                    {item.imageCredit ? (
                      <Text size="xs" c="dimmed">
                        {t('siteswap.trivia.pictureImageCredit', {
                          imageCredit: item.imageCredit,
                        })}
                      </Text>
                    ) : null}
                  </Group>
                ) : null}
              </Stack>
              {isAdmin && !item.builtin ? (
                <Group gap={4} wrap="nowrap">
                  <Tooltip label={t('common.edit')}>
                    <ActionIcon
                      aria-label={t('common.editNoun', {
                        noun: lowercaseFirst(t('siteswap.trivia.trivia')),
                      })}
                      onClick={() => setForm(item)}
                    >
                      <EditIcon size={16} />
                    </ActionIcon>
                  </Tooltip>
                  <Tooltip label={t('common.delete')}>
                    <ActionIcon
                      color={dangerColor}
                      aria-label={t('siteswap.trivia.deleteTrivia')}
                      onClick={() => setDeleting(item)}
                    >
                      <DeleteIcon size={16} />
                    </ActionIcon>
                  </Tooltip>
                </Group>
              ) : null}
            </Group>
          ))}
        </Stack>

        <Modal
          opened={form !== undefined}
          onClose={() => setForm(undefined)}
          title={
            form
              ? t('common.editNoun', {
                  noun: lowercaseFirst(t('siteswap.trivia.trivia')),
                })
              : t('siteswap.trivia.addTrivia')
          }
          // Seven fields: scrollable, and a full-height sheet on a phone.
          scrollAreaComponent={ScrollArea.Autosize}
        >
          {form !== undefined ? (
            <TriviaForm editing={form} notation={notation} onClose={() => setForm(undefined)} />
          ) : null}
        </Modal>
        <DeleteConfirmModal
          opened={deleting !== null}
          onClose={() => setDeleting(null)}
          what="this fact"
          onConfirm={async () => {
            if (!deleting) return
            await deleteTrivia(deleting.id)
            await queryClient.invalidateQueries({ queryKey: triviaQueries.all() })
          }}
        >
          {deleting ? <Text size="sm">{deleting.title}</Text> : null}
        </DeleteConfirmModal>
      </Stack>
    </>
  )
}
