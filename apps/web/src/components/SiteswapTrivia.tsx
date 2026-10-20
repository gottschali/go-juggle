import {
  ActionIcon,
  Alert,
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
import { useMediaQuery } from '@mantine/hooks'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { errorMessage } from '../api/auth'
import { createTrivia, deleteTrivia, fetchTrivia, updateTrivia } from '../api/trivia'
import type { Trivia, TriviaFields } from '../api/types'
import { dangerColor, triviaColor } from '../colors'
import { useCurrentUser } from '../hooks/useCurrentUser'
import { AddIcon, DeleteIcon, EditIcon, TriviaIcon } from '../icons'
import { uuidv7 } from '../lib/uuid'
import { DeleteConfirmModal } from './DeleteConfirmModal'

/** A path within the app (/apps/plz) rather than a link out. */
const isAppPath = (url: string) => url.startsWith('/') && !url.startsWith('//')

/** A picture the app serves itself; the API only accepts such relative paths. */
const imageUrl = (path: string) => `${import.meta.env.BASE_URL.replace(/\/?$/, '/')}${path}`

function TriviaLink({ url }: { url: string }) {
  if (isAppPath(url)) {
    return (
      <Anchor component={Link} to={url} size="xs">
        More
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
      title="The original picture"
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
  const queryClient = useQueryClient()
  const [fields, setFields] = useState<TriviaFields>(() =>
    editing ? fieldsOf(editing) : emptyFields(notation),
  )
  const [error, setError] = useState<string | null>(null)
  const set = (key: keyof TriviaFields) => (event: { currentTarget: { value: string } }) => {
    const value = event.currentTarget.value
    setFields((f) => ({ ...f, [key]: value }))
  }

  const save = useMutation({
    mutationFn: () => (editing ? updateTrivia(editing.id, fields) : createTrivia(uuidv7(), fields)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['trivia'] })
      onClose()
    },
    onError: async (err) => setError(await errorMessage(err)),
  })

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate()
      }}
    >
      <Stack gap="sm">
        <TextInput
          label="Siteswap"
          description="The pattern as the fact has it; any rotation shows it too."
          required
          value={fields.notation}
          onChange={set('notation')}
        />
        <TextInput
          label="Title"
          required
          maxLength={200}
          value={fields.title}
          onChange={set('title')}
          data-autofocus
        />
        <Textarea
          label="Description"
          autosize
          minRows={2}
          maxLength={2000}
          value={fields.description ?? ''}
          onChange={set('description')}
        />
        <TextInput
          label="Link"
          description="An https:// address, or a page of the app like /apps/plz."
          value={fields.linkUrl ?? ''}
          onChange={set('linkUrl')}
        />
        <TextInput
          label="Picture"
          description="A file the app serves, like flags/towns/1115.png."
          value={fields.imagePath ?? ''}
          onChange={set('imagePath')}
        />
        <Group grow wrap="wrap">
          <TextInput
            label="Picture credit"
            miw={180}
            value={fields.imageCredit ?? ''}
            onChange={set('imageCredit')}
          />
          <TextInput
            label="Original picture"
            miw={180}
            placeholder="https://"
            value={fields.imageSource ?? ''}
            onChange={set('imageSource')}
          />
        </Group>
        {error ? <Alert color={dangerColor}>{error}</Alert> : null}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={save.isPending}>
            {editing ? 'Save' : 'Add'}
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
  const isAdmin = Boolean(useCurrentUser().data?.isAdmin)
  const queryClient = useQueryClient()
  // No retries: a server without a database has no trivia route at all.
  const query = useQuery({
    queryKey: ['trivia', notation],
    queryFn: () => fetchTrivia(notation),
    retry: false,
  })
  // undefined: no form; null: a new fact; a Trivia: editing it.
  const [form, setForm] = useState<Trivia | null | undefined>(undefined)
  const narrow = useMediaQuery('(max-width: 48em)') ?? false
  const [deleting, setDeleting] = useState<Trivia | null>(null)

  const trivia = query.data ?? []
  if (trivia.length === 0 && !isAdmin) return null

  return (
    <>
      <Divider />
      <Stack gap="xs">
        <Group justify="space-between" align="center">
          <Title order={5}>Trivia</Title>
          {isAdmin ? (
            <Button
              size="xs"
              variant="subtle"
              leftSection={<AddIcon size={14} />}
              onClick={() => setForm(null)}
            >
              Add trivia
            </Button>
          ) : null}
        </Group>
        {trivia.length === 0 ? (
          <Text size="sm" c="dimmed">
            No trivia about this pattern yet.
          </Text>
        ) : null}
        <Stack gap="sm" component="ul" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {trivia.map((t) => (
            <Group key={t.id} component="li" gap="sm" wrap="nowrap" align="flex-start">
              <TriviaBullet trivia={t} />
              <Stack gap={2} style={{ flex: 1, minWidth: 0 }}>
                <Text size="sm" fw={500}>
                  {t.title}
                </Text>
                {t.description ? (
                  <Text size="sm" c="dimmed" style={{ whiteSpace: 'pre-line' }}>
                    {t.description}
                  </Text>
                ) : null}
                {t.linkUrl || t.imageCredit ? (
                  <Group gap="xs">
                    {t.linkUrl ? <TriviaLink url={t.linkUrl} /> : null}
                    {t.imageCredit ? (
                      <Text size="xs" c="dimmed">
                        Picture: {t.imageCredit}
                      </Text>
                    ) : null}
                  </Group>
                ) : null}
              </Stack>
              {isAdmin && !t.builtin ? (
                <Group gap={4} wrap="nowrap">
                  <Tooltip label="Edit">
                    <ActionIcon
                      variant="subtle"
                      aria-label="Edit trivia"
                      onClick={() => setForm(t)}
                    >
                      <EditIcon size={16} />
                    </ActionIcon>
                  </Tooltip>
                  <Tooltip label="Delete">
                    <ActionIcon
                      variant="subtle"
                      color={dangerColor}
                      aria-label="Delete trivia"
                      onClick={() => setDeleting(t)}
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
          title={form ? 'Edit trivia' : 'Add trivia'}
          // Seven fields do not fit a phone in a centered box: full screen
          // there, and scrollable either way.
          fullScreen={narrow}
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
            await queryClient.invalidateQueries({ queryKey: ['trivia'] })
          }}
        >
          {deleting ? <Text size="sm">{deleting.title}</Text> : null}
        </DeleteConfirmModal>
      </Stack>
    </>
  )
}
