import { Group, Input, Text, Tooltip, UnstyledButton } from '@mantine/core'
import { useState } from 'react'
import { difficultyLevelColor } from '../colors'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'
import { MAX_DIFFICULTY } from '../lib/trickFilter'

const levelColor = difficultyLevelColor

interface DifficultyPickerProps {
  /** 1-10, or '' for not rated. */
  value: number | ''
  onChange: (value: number | '') => void
  label?: string
  /** Bar height in px; the default suits a form, smaller suits inline use. */
  height?: number
}

/**
 * A 1-10 difficulty rating as a row of bars, picked like the props
 * picker's balls: hover to preview, click to set. Clicking the current
 * rating again clears it, since a difficulty is optional.
 */
export function DifficultyPicker({
  value,
  onChange,
  label = i18next.t('shared.difficulty', 'Difficulty'),
  height = 22,
}: DifficultyPickerProps) {
  const { t } = useTranslation()
  const [hover, setHover] = useState(0)
  const active = hover || (value === '' ? 0 : value)

  return (
    <Input.Wrapper label={label}>
      <Group gap="sm" wrap="nowrap" align="center">
        <Group
          gap={3}
          wrap="nowrap"
          onMouseLeave={() => setHover(0)}
          role="radiogroup"
          aria-label={label}
        >
          {Array.from({ length: MAX_DIFFICULTY }, (_, i) => {
            const n = i + 1
            const filled = n <= active
            return (
              <Tooltip
                key={n}
                label={
                  value === n
                    ? t('ui.nOutOfMClickToClear', '{{n}}/{{m}} (click to clear)', {
                        n,
                        m: MAX_DIFFICULTY,
                      })
                    : `${n}/${MAX_DIFFICULTY}`
                }
              >
                <UnstyledButton
                  role="radio"
                  aria-checked={value === n}
                  aria-label={t('shared.difficultyNOutOfM', 'Difficulty {{n}} of {{m}}', {
                    n,
                    m: MAX_DIFFICULTY,
                  })}
                  onMouseEnter={() => setHover(n)}
                  onFocus={() => setHover(n)}
                  onBlur={() => setHover(0)}
                  onClick={() => onChange(value === n ? '' : n)}
                  style={{
                    width: Math.round(height * 0.55),
                    height: Math.round(height * (0.55 + (0.45 * n) / MAX_DIFFICULTY)),
                    borderRadius: 3,
                    alignSelf: 'flex-end',
                    background: filled ? levelColor(n) : 'var(--mantine-color-default-border)',
                    opacity:
                      filled && hover > 0 && n <= hover && value !== '' && n > value ? 0.6 : 1,
                    transition: 'background 80ms ease',
                  }}
                />
              </Tooltip>
            )
          })}
        </Group>
        <Text
          size="sm"
          c="dimmed"
          style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', userSelect: 'none' }}
        >
          {value === '' ? (
            t('ui.notRated', 'Not rated')
          ) : (
            <>
              <Text component="span" fw={700} c="var(--mantine-color-text)">
                {value}
              </Text>
              /{MAX_DIFFICULTY}
            </>
          )}
        </Text>
      </Group>
    </Input.Wrapper>
  )
}
