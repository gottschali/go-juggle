import { Group, Input, NumberInput, Text, type MantineSize } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import { media } from '../breakpoints'
import { useState } from 'react'
import { splitDuration } from '../lib/duration'
import { DurationPicker } from './DurationPicker'

interface DurationInputProps {
  /** The duration in seconds, or '' for none. */
  value: number | ''
  onChange: (seconds: number | '') => void
  label?: string
  description?: string
  size?: MantineSize
  /** Show an hours field (default true); without it, minutes may exceed 59. */
  withHours?: boolean
  disabled?: boolean
  /** 'unstyled' drops the fields' borders, for embedding in another input-like box. */
  variant?: 'default' | 'unstyled'
  'aria-label'?: string
}

type Parts = { hours: string; minutes: string; seconds: string }

const toParts = (value: number | '', withHours: boolean): Parts => {
  if (value === '') return { hours: '', minutes: '', seconds: '' }
  const { hours, minutes, seconds } = splitDuration(value)
  if (!withHours)
    return { hours: '', minutes: String(hours * 60 + minutes), seconds: String(seconds) }
  return { hours: hours ? String(hours) : '', minutes: String(minutes), seconds: String(seconds) }
}

const toSeconds = (parts: Parts, withHours: boolean): number | '' => {
  if (!parts.hours && !parts.minutes && !parts.seconds) return ''
  const n = (s: string) => Number(s) || 0
  return (withHours ? n(parts.hours) * 3600 : 0) + n(parts.minutes) * 60 + n(parts.seconds)
}

/**
 * A duration as separate hours, minutes, and seconds fields, valued in
 * seconds: the one way to enter a duration anywhere in the app. Fields
 * accept any whole number while typing (90 seconds is fine) and are
 * tidied into proper units when focus leaves the input. On a touch screen,
 * where small fields are fiddly to type into, it's a button opening a
 * picker with reels instead (DurationPicker).
 */
export function DurationInput({
  value,
  onChange,
  label,
  description,
  size = 'sm',
  withHours = true,
  disabled,
  variant = 'default',
  'aria-label': ariaLabel,
}: DurationInputProps) {
  const [parts, setParts] = useState<Parts>(() => toParts(value, withHours))
  const [seen, setSeen] = useState(value)
  const touch = useMediaQuery(media.coarsePointer)

  // Follow outside changes (a form reset, a loaded value), but not the
  // echo of our own edits, which would reformat a field mid-typing.
  if (value !== seen) {
    setSeen(value)
    if (toSeconds(parts, withHours) !== value) setParts(toParts(value, withHours))
  }

  const update = (key: keyof Parts, raw: string | number) => {
    const next = { ...parts, [key]: raw === '' ? '' : String(Math.max(0, Math.floor(Number(raw)))) }
    setParts(next)
    onChange(toSeconds(next, withHours))
  }

  const field = (key: keyof Parts, unit: string, name: string) => (
    <Group gap={2} wrap="nowrap">
      <NumberInput
        size={size}
        variant={variant}
        w={variant === 'unstyled' ? 28 : size === 'xs' ? 48 : 60}
        min={0}
        hideControls
        allowDecimal={false}
        allowNegative={false}
        placeholder="0"
        value={parts[key]}
        onChange={(v) => update(key, v)}
        disabled={disabled}
        aria-label={`${ariaLabel ?? label ?? 'Duration'} ${name}`}
        styles={{ input: { textAlign: 'right' } }}
      />
      <Text size={size} c="dimmed">
        {unit}
      </Text>
    </Group>
  )

  if (touch) {
    return (
      <Input.Wrapper label={label} description={description} size={size}>
        <DurationPicker
          value={value}
          onChange={onChange}
          withHours={withHours}
          size={size === 'xs' || size === 'md' ? size : 'sm'}
          disabled={disabled}
          aria-label={ariaLabel ?? label}
        />
      </Input.Wrapper>
    )
  }

  return (
    <Input.Wrapper label={label} description={description} size={size}>
      <Group
        gap="xs"
        wrap="nowrap"
        onBlur={(e) => {
          // Tidy up (e.g. 90s into 1m 30s) once focus leaves all three fields.
          if (!e.currentTarget.contains(e.relatedTarget as Node | null))
            setParts(toParts(toSeconds(parts, withHours), withHours))
        }}
      >
        {withHours ? field('hours', 'h', 'hours') : null}
        {field('minutes', 'm', 'minutes')}
        {field('seconds', 's', 'seconds')}
      </Group>
    </Input.Wrapper>
  )
}
