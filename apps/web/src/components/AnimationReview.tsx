import {
  ActionIcon,
  Anchor,
  Button,
  Group,
  Paper,
  SegmentedControl,
  Select,
  Stack,
  Text,
  TextInput,
} from '@mantine/core'
import { useLocalStorage } from '@mantine/hooks'
import { useEffect, useState } from 'react'
import animations from '../../../../internal/builtin/data/libraryofjuggling-animation.json' with { type: 'json' }
import loj from '../../../../internal/builtin/data/libraryofjuggling.json' with { type: 'json' }
import type { TrickAnimation } from '../api/types'
import { dangerColor, warningColor } from '../colors'
import { DoneIcon, NextIcon, PreviousIcon, WarningIcon } from '../icons'
import {
  fromTrickAnimation,
  toTrickAnimation,
  type AnimatorSettings,
} from '../lib/animatorSettings'
import { useUrlState } from '../lib/urlState'
import type { Remark } from './EventTimelinePanel'
import PatternAnimatorHarness from './PatternAnimatorHarness'

// The review page for the Library of Juggling tricks' animations (#366), in
// the Dev menu: the pattern animator on one trick at a time, with a bar over
// it to pick the trick and approve it or say what is wrong. Its GIF is in the
// animator's clip panel, remarks on single events on its timeline. A review
// saves through the server's dev routes (internal/web/dev_handlers.go, on
// with `make run`) into internal/builtin/data/libraryofjuggling-animation.json,
// so it is a diff to commit; without them the page shows the data the app was
// built with. Throwaway dev tooling, kept small.

/**
 * A trick's entry: its stored animation, the triage (needs, note) and the
 * review: reviewed is true once approved, false once found wrong, absent
 * until someone has looked, comment says what is wrong, and remarks what
 * is wrong at one event.
 */
type Entry = TrickAnimation & {
  needs: string[]
  note?: string
  reviewed?: boolean
  comment?: string
  remarks?: Remark[]
}
type Trick = (typeof loj.tricks)[number]
type Status = 'unreviewed' | 'approved' | 'wrong'

const LOJ_REVIEW_PATH = '/api/v1/dev/loj-review'

// The data as the app was built with it, brought up to date from the
// server's file when the page opens (it changes with every save).
const ENTRIES = { ...(animations.tricks as Record<string, Entry>) }
const NEEDS = animations.needs as Record<string, string>
const TRICKS: Trick[] = loj.tricks

const statusOf = (e: Entry): Status =>
  e.reviewed === undefined ? 'unreviewed' : e.reviewed ? 'approved' : 'wrong'

const FILTERS: { value: string; label: string; keep: (e: Entry) => boolean }[] = [
  { value: 'all', label: 'All tricks', keep: () => true },
  { value: 'unreviewed', label: 'Not reviewed', keep: (e) => statusOf(e) === 'unreviewed' },
  { value: 'approved', label: 'Approved', keep: (e) => statusOf(e) === 'approved' },
  { value: 'wrong', label: 'Wrong', keep: (e) => statusOf(e) === 'wrong' },
  { value: 'preset', label: 'Has a preset', keep: (e) => !!e.preset },
  { value: 'nothing', label: 'Needs nothing', keep: (e) => e.needs.length === 0 },
  ...Object.keys(NEEDS).map((need) => ({
    value: `need:${need}`,
    label: `Needs ${need}`,
    keep: (e: Entry) => e.needs.includes(need),
  })),
]

const STATUS_OPTIONS: { value: Status; label: string }[] = [
  { value: 'unreviewed', label: 'Not reviewed' },
  { value: 'approved', label: 'Approved' },
  { value: 'wrong', label: 'Wrong' },
]

interface Draft {
  status: Status
  comment: string
  remarks: Remark[]
}

/** The entry as the data file stores it: only the animation that differs from the defaults. */
function entryOf(base: Entry, s: AnimatorSettings, d: Draft): Entry {
  return {
    // the playback speed is the viewer's, not the trick's
    ...toTrickAnimation({ ...s, speed: fromTrickAnimation(base).speed }),
    needs: base.needs,
    ...(base.note && { note: base.note }),
    ...(d.status !== 'unreviewed' && { reviewed: d.status === 'approved' }),
    ...(d.comment.trim() && { comment: d.comment.trim() }),
    ...(d.remarks.length && { remarks: d.remarks }),
  }
}

/** JSON with each object's keys in order, so two entries compare whatever order the file keeps. */
const sorted = (v: unknown): string =>
  JSON.stringify(v, (_, x: unknown) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b)))
      : x,
  )

/** Whether the server's dev routes answer, after loading their data into ENTRIES: null while asking. */
function useReviewData() {
  const [live, setLive] = useState<boolean | null>(null)
  useEffect(() => {
    let gone = false
    fetch(LOJ_REVIEW_PATH)
      .then(async (res) => {
        if (!res.ok) throw new Error(res.statusText)
        const data = (await res.json()) as { tricks: Record<string, Entry> }
        Object.assign(ENTRIES, data.tricks)
        if (!gone) setLive(true)
      })
      .catch(() => !gone && setLive(false))
    return () => {
      gone = true
    }
  }, [])
  return live
}

export default function AnimationReview() {
  const live = useReviewData()
  const [filter, setFilter] = useLocalStorage({ key: 'loj-review-filter', defaultValue: 'all' })
  const [current, setCurrent] = useUrlState('animationReviewTrick', TRICKS[0].slug)
  // a save or a reset loads the trick afresh
  const [loads, setLoads] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // ENTRIES changes once the server's data is in (live), so this is worked out on each render
  const keep = (FILTERS.find((f) => f.value === filter) ?? FILTERS[0]).keep
  const shown = TRICKS.filter((t) => keep(ENTRIES[t.slug]))
  const index = shown.findIndex((t) => t.slug === current)
  const trick = shown[index] ?? shown[0]
  const entry = trick ? ENTRIES[trick.slug] : undefined
  const step = (dir: 1 | -1) => {
    if (shown.length)
      setCurrent(shown[(Math.max(index, 0) + dir + shown.length) % shown.length].slug)
  }
  // Left and right step through the list, unless a field has the keys.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el?.closest('input, textarea, select, [contenteditable="true"], [role="slider"]')) return
      if (e.key === 'ArrowRight') step(1)
      if (e.key === 'ArrowLeft') step(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // The review being written, for the trick loaded (its key).
  const key = trick ? `${trick.slug}|${loads}` : ''
  const [draft, setDraft] = useState<Draft & { key: string }>({
    key: '',
    status: 'unreviewed',
    comment: '',
    remarks: [],
  })
  const d: Draft =
    draft.key === key || !entry
      ? draft
      : { status: statusOf(entry), comment: entry.comment ?? '', remarks: entry.remarks ?? [] }
  const update = (patch: Partial<Draft>) => setDraft({ ...d, ...patch, key })

  const save = async (next: Entry) => {
    if (!trick) return
    setSaving(true)
    setError(null)
    try {
      const res = await fetch(LOJ_REVIEW_PATH, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: trick.slug, entry: next }),
      })
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { detail?: string }
        throw new Error(body.detail ?? `${res.status} ${res.statusText}`)
      }
      ENTRIES[trick.slug] = next
      setLoads((n) => n + 1)
    } catch (err) {
      setError(`Not saved: ${(err as Error).message}`)
    } finally {
      setSaving(false)
    }
  }

  const count = (s: Status) => TRICKS.filter((t) => statusOf(ENTRIES[t.slug]) === s).length
  const bar = (settings: AnimatorSettings) => {
    const next = entry ? entryOf(entry, settings, d) : null
    const changed = !!entry && sorted(next) !== sorted(entry)
    return (
      <Paper shadow="md" radius="md" p="xs">
        <Stack gap={6}>
          <Group gap="xs" align="center">
            <Select
              aria-label="Trick"
              size="xs"
              w={260}
              searchable
              allowDeselect={false}
              data={shown.map((t) => ({ value: t.slug, label: t.name }))}
              value={trick?.slug ?? null}
              onChange={(v) => v && setCurrent(v)}
              renderOption={({ option }) => {
                const s = statusOf(ENTRIES[option.value])
                return (
                  <Group gap={6} wrap="nowrap">
                    {s === 'approved' ? <DoneIcon size={14} aria-label="Approved" /> : null}
                    {s === 'wrong' ? <WarningIcon size={14} aria-label="Wrong" /> : null}
                    {option.label}
                  </Group>
                )
              }}
            />
            <Group gap={4} wrap="nowrap">
              <ActionIcon variant="default" aria-label="Previous trick" onClick={() => step(-1)}>
                <PreviousIcon size={16} />
              </ActionIcon>
              <ActionIcon variant="default" aria-label="Next trick" onClick={() => step(1)}>
                <NextIcon size={16} />
              </ActionIcon>
            </Group>
            <Select
              aria-label="Show"
              size="xs"
              w={160}
              data={FILTERS.map(({ value, label }) => ({ value, label }))}
              value={filter}
              onChange={(v) => setFilter(v ?? 'all')}
              allowDeselect={false}
            />
            <Text size="xs" c="dimmed">
              {shown.length} shown; {count('approved')} approved, {count('wrong')} wrong,{' '}
              {count('unreviewed')} to go
            </Text>
            {trick ? (
              <Anchor href={trick.url} target="_blank" rel="noreferrer" size="xs">
                Library of Juggling page
              </Anchor>
            ) : null}
          </Group>
          {trick && entry && next ? (
            <Group gap="xs" align="center">
              <SegmentedControl
                aria-label="Review"
                size="xs"
                data={STATUS_OPTIONS}
                value={d.status}
                onChange={(v) => update({ status: v as Status })}
              />
              <TextInput
                aria-label="What is wrong"
                placeholder="What is wrong, or what it still needs"
                size="xs"
                flex={1}
                miw={200}
                value={d.comment}
                onChange={(e) => update({ comment: e.currentTarget.value })}
              />
              <Button
                size="xs"
                loading={saving}
                disabled={!changed || live !== true}
                onClick={() => void save(next)}
              >
                Save
              </Button>
              <Button
                size="xs"
                variant="default"
                disabled={!changed}
                onClick={() => setLoads((n) => n + 1)}
              >
                Reset
              </Button>
            </Group>
          ) : null}
          <Text size="xs" c="dimmed">
            {!trick
              ? 'No trick matches.'
              : !trick.siteswap
                ? 'No siteswap in the data, so nothing to animate.'
                : entry?.needs.length
                  ? `Needs: ${entry.needs.map((n) => `${n} (${NEEDS[n]})`).join('; ')}`
                  : 'Needs nothing: the siteswap with the default hands is the trick.'}
            {entry?.note ? ` Note: ${entry.note}` : ''}
          </Text>
          {live === false ? (
            <Text size="xs" c={warningColor}>
              The server&apos;s dev routes don&apos;t answer, so this is the data the app was built
              with, and saving is off. Start the server with make run.
            </Text>
          ) : null}
          {error ? (
            <Text size="xs" c={dangerColor}>
              {error}
            </Text>
          ) : null}
        </Stack>
      </Paper>
    )
  }

  return (
    <PatternAnimatorHarness
      review={{
        trick:
          trick?.siteswap && entry
            ? {
                key,
                pattern: trick.siteswap,
                settings: fromTrickAnimation(entry),
                gif: trick.gif,
              }
            : null,
        remarks: d.remarks,
        onRemarksChange: (remarks) => update({ remarks }),
        bar,
      }}
    />
  )
}
