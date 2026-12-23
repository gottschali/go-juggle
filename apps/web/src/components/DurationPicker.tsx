import { Button, Chip, Group, Modal, Stack, Text, TextInput, UnstyledButton } from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { formatDuration, splitDuration } from '../lib/duration'
import classes from './DurationPicker.module.css'
import { useTranslation } from 'react-i18next'

const ITEM_HEIGHT = 40

/** Durations offered with one tap. */
const QUICK_PICKS = [10, 30, 60, 120, 300, 600]
const INCREMENT_SECONDS = 5

/**
 * A wheel of the numbers 0 to count - 1: scrolling snaps one under the
 * band, which is the value. Follows value when it changes from outside
 * (a quick pick, +5s).
 */
function Reel({
  count,
  value,
  onChange,
  unit,
}: {
  count: number
  value: number
  onChange: (n: number) => void
  unit: string
}) {
  const id = useId()
  const ref = useRef<HTMLDivElement>(null)
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null)
  const placed = useRef(false)

  useEffect(() => {
    const el = ref.current
    if (!el || Math.round(el.scrollTop / ITEM_HEIGHT) === value) return
    // Jump into place when the dialog opens, glide on later changes.
    el.scrollTo({ top: value * ITEM_HEIGHT, behavior: placed.current ? 'smooth' : 'auto' })
    placed.current = true
  }, [value])
  useEffect(
    () => () => {
      if (settle.current) clearTimeout(settle.current)
    },
    [],
  )

  return (
    <Stack gap={2} align="center">
      <div
        ref={ref}
        className={classes.reel}
        role="listbox"
        aria-label={unit}
        tabIndex={0}
        onScroll={(e) => {
          const top = e.currentTarget.scrollTop
          if (settle.current) clearTimeout(settle.current)
          // Read the value once the snap has come to rest.
          settle.current = setTimeout(() => {
            const n = Math.max(0, Math.min(count - 1, Math.round(top / ITEM_HEIGHT)))
            if (n !== value) onChange(n)
          }, 90)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' && value > 0) onChange(value - 1)
          if (e.key === 'ArrowDown' && value < count - 1) onChange(value + 1)
        }}
        // The listbox keeps the focus and the keys; a click picks the option
        // under it.
        onClick={(e) => {
          const option = (e.target as HTMLElement).closest<HTMLElement>('[role="option"]')
          if (option?.dataset.value) onChange(Number(option.dataset.value))
        }}
        aria-activedescendant={`${id}-${value}`}
      >
        <div className={classes.spacer} />
        {Array.from({ length: count }, (_, n) => (
          <div
            key={n}
            id={`${id}-${n}`}
            className={classes.item}
            role="option"
            aria-selected={n === value}
            data-selected={n === value || undefined}
            data-value={n}
          >
            {String(n).padStart(2, '0')}
          </div>
        ))}
        <div className={classes.spacer} />
      </div>
      <Text size="xs" c="dimmed">
        {unit}
      </Text>
    </Stack>
  )
}

interface DurationPickerProps {
  value: number | ''
  onChange: (seconds: number | '') => void
  withHours: boolean
  size: 'xs' | 'sm' | 'md'
  disabled?: boolean
  'aria-label'?: string
}

/**
 * Duration entry for touch screens: a button showing the duration that
 * opens a dialog with reels for the hours, minutes and seconds, common
 * durations to pick with one tap, and five seconds more or less, instead
 * of small fields to type digits into. The duration at the top is one
 * field too, taking the whole time in seconds from the keyboard.
 */
export function DurationPicker({
  value,
  onChange,
  withHours,
  size,
  disabled,
  'aria-label': ariaLabel,
}: DurationPickerProps) {
  const { t } = useTranslation()
  const [opened, { open, close }] = useDisclosure(false)
  const [draft, setDraft] = useState(0)
  const { hours, minutes, seconds } = splitDuration(draft)
  const set = (h: number, m: number, s: number) => setDraft(Math.max(0, h * 3600 + m * 60 + s))
  // The longest the reels can show.
  const max = withHours ? 24 * 3600 - 1 : 600 * 60 - 1
  // The seconds as typed while the field has focus, so "0" or "" stay as
  // they are rather than turning into the formatted duration.
  const [typed, setTyped] = useState<string | null>(null)
  const done = () => {
    onChange(draft === 0 ? '' : draft)
    close()
  }

  return (
    <>
      <UnstyledButton
        onClick={() => {
          setDraft(value === '' ? 0 : value)
          open()
        }}
        disabled={disabled}
        // The name starts from the label and ends with what the button shows.
        aria-label={
          value === ''
            ? (ariaLabel ?? t('practice.duration'))
            : `${ariaLabel ?? 'Duration'} ${formatDuration(value)}`
        }
        fz={size}
        px={4}
        c={value === '' ? 'dimmed' : undefined}
        style={{ whiteSpace: 'nowrap', minWidth: 70 }}
      >
        {value === '' ? t('practice.duration') : formatDuration(value)}
      </UnstyledButton>
      {/* Opened from a popover too (a goal's target), which floats at 300 over a
          modal's 200 and would cover it. */}
      <Modal
        opened={opened}
        onClose={close}
        title={t('practice.duration')}
        centered
        size="sm"
        zIndex={400}
      >
        <Stack gap="md">
          <TextInput
            variant="unstyled"
            size="xl"
            inputMode="numeric"
            enterKeyHint="done"
            aria-label={t('practice.durationPicker.inSeconds')}
            placeholder={typed === null ? undefined : t('practice.durationPicker.seconds')}
            value={
              typed === null
                ? formatDuration(draft)
                : Number(typed || 0) === draft
                  ? typed
                  : String(draft)
            }
            onFocus={(e) => {
              setTyped(draft === 0 ? '' : String(draft))
              e.currentTarget.select()
            }}
            onBlur={() => setTyped(null)}
            onChange={(e) => {
              const digits = e.currentTarget.value.replace(/\D/g, '')
              setTyped(digits)
              setDraft(Math.min(max, Number(digits || 0)))
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') done()
            }}
            styles={{
              input: {
                textAlign: 'center',
                fontWeight: 600,
                fontVariantNumeric: 'tabular-nums',
                borderBottom: '1px dashed var(--mantine-color-default-border)',
              },
            }}
          />
          <div
            className={classes.reels}
            style={{ '--reel-item': `${ITEM_HEIGHT}px` } as CSSProperties}
          >
            <div className={classes.band} />
            <Group justify="center" gap="md" wrap="nowrap">
              {withHours ? (
                <Reel
                  count={24}
                  value={hours}
                  unit="hours"
                  onChange={(h) => set(h, minutes, seconds)}
                />
              ) : null}
              <Reel
                count={withHours ? 60 : 600}
                value={withHours ? minutes : hours * 60 + minutes}
                unit="minutes"
                onChange={(m) => set(withHours ? hours : 0, m, seconds)}
              />
              <Reel
                count={60}
                value={seconds}
                unit="seconds"
                onChange={(s) => set(hours, minutes, s)}
              />
            </Group>
          </div>
          <Group justify="center" gap="xs">
            <Button
              variant="default"
              onClick={() => setDraft((d) => Math.max(0, d - INCREMENT_SECONDS))}
            >
              −{t('practice.secondsS', { seconds: INCREMENT_SECONDS })}
            </Button>
            <Button variant="default" onClick={() => setDraft((d) => d + INCREMENT_SECONDS)}>
              +{t('practice.secondsS', { seconds: INCREMENT_SECONDS })}
            </Button>
          </Group>
          <Group justify="center" gap={6}>
            {QUICK_PICKS.map((s) => (
              <Chip key={s} size="sm" checked={draft === s} onChange={() => setDraft(s)}>
                {formatDuration(s)}
              </Chip>
            ))}
          </Group>
          <Group justify="space-between">
            <Button
              variant="subtle"
              onClick={() => {
                onChange('')
                close()
              }}
            >
              {t('common.clear')}
            </Button>
            <Button onClick={done}>{t('common.done')}</Button>
          </Group>
        </Stack>
      </Modal>
    </>
  )
}
