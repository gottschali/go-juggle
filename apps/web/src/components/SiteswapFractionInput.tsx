import { Button, Group, SimpleGrid, Stack, Text, TextInput, Tooltip } from '@mantine/core'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { fractionSlash, subscriptDigits, superscriptDigits } from '../lib/typedFractions'

const presetDigits = ['1', '2', '3', '4', '5', '6']

function formatFraction(numerator: string, denominator: string) {
  if (!numerator || !denominator || BigInt(denominator) === 0n) return ''
  const num = BigInt(numerator)
  const den = BigInt(denominator)
  let a = num
  let b = den
  while (b !== 0n) [a, b] = [b, a % b]
  const whole = num / den
  const rest = (num % den) / a
  if (!rest) return String(whole)
  const top = Array.from(String(rest), (digit) => superscriptDigits[Number(digit)]).join('')
  const bottom = Array.from(String(den / a), (digit) => subscriptDigits[Number(digit)]).join('')
  return (whole ? String(whole) : '') + top + fractionSlash + bottom
}

export function SiteswapFractionInput({
  onInsert,
  onCancel,
}: {
  onInsert: (fraction: string) => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const [numerator, setNumerator] = useState('')
  const [denominator, setDenominator] = useState('')
  const [active, setActive] = useState<'numerator' | 'denominator'>('numerator')
  const [presetsOpen, setPresetsOpen] = useState(false)
  const numeratorInput = useRef<HTMLInputElement>(null)
  const denominatorInput = useRef<HTMLInputElement>(null)
  const activeInput = active === 'numerator' ? numeratorInput : denominatorInput
  const setDigits = active === 'numerator' ? setNumerator : setDenominator
  const formatted = formatFraction(numerator, denominator)

  useEffect(() => numeratorInput.current?.focus(), [])

  function editDigits(text: string) {
    const element = activeInput.current
    if (!element) return
    const start = element.selectionStart ?? element.value.length
    const end = element.selectionEnd ?? start
    const first = text || start !== end ? start : Math.max(0, start - 1)
    const next = element.value.slice(0, first) + text + element.value.slice(end)
    setDigits(next)
    element.focus()
    requestAnimationFrame(() => element.setSelectionRange(first + text.length, first + text.length))
  }

  const insert = () => {
    if (formatted) onInsert(formatted)
  }

  return (
    <Stack gap="xs" role="group" aria-label={t('siteswap.input.customFraction')}>
      <Group>
        <Tooltip label={t('siteswap.input.browsePresets')}>
          <Button
            variant="subtle"
            aria-expanded={presetsOpen}
            onClick={() => setPresetsOpen(!presetsOpen)}
          >
            {t('siteswap.input.presetFractions')}
          </Button>
        </Tooltip>
      </Group>
      {presetsOpen && (
        <SimpleGrid
          cols={6}
          spacing={4}
          role="group"
          aria-label={t('siteswap.input.presetFractions')}
        >
          {presetDigits.flatMap((top) =>
            presetDigits.map((bottom) => {
              const label = top + '/' + bottom
              return top === bottom ? (
                <span key={label} />
              ) : (
                <Tooltip
                  key={label}
                  label={t('siteswap.input.presetFraction', {
                    numerator: top,
                    denominator: bottom,
                  })}
                >
                  <Button
                    px={0}
                    h={44}
                    variant="default"
                    onClick={() => {
                      setNumerator(top)
                      setDenominator(bottom)
                      setPresetsOpen(false)
                      denominatorInput.current?.focus()
                    }}
                  >
                    {label}
                  </Button>
                </Tooltip>
              )
            }),
          )}
        </SimpleGrid>
      )}
      <Group wrap="nowrap" gap="xs">
        <TextInput
          ref={numeratorInput}
          aria-label={t('siteswap.input.numerator')}
          inputMode="none"
          value={numerator}
          onFocus={() => setActive('numerator')}
          onChange={(event) => setNumerator(event.currentTarget.value.replace(/\D/g, ''))}
          onKeyDown={(event) => {
            if (event.key === '/') {
              event.preventDefault()
              denominatorInput.current?.focus()
            }
          }}
        />
        <Tooltip label={t('siteswap.input.enterDenominator')}>
          <Button
            px="xs"
            size="md"
            aria-label={t('siteswap.input.goToDenominator')}
            tabIndex={-1}
            variant="subtle"
            onClick={() => denominatorInput.current?.focus()}
          >
            <Text component="span" ff="monospace" fw={700} fz={26} lh={1}>
              /
            </Text>
          </Button>
        </Tooltip>
        <TextInput
          ref={denominatorInput}
          aria-label={t('siteswap.input.denominator')}
          inputMode="none"
          value={denominator}
          onFocus={() => setActive('denominator')}
          onChange={(event) => setDenominator(event.currentTarget.value.replace(/\D/g, ''))}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              insert()
            }
          }}
        />
        {formatted && (
          <Text aria-live="polite" size="sm">
            {formatted}
          </Text>
        )}
      </Group>
      <SimpleGrid cols={5} spacing={4}>
        {Array.from('1234567890', (digit) => (
          <Tooltip key={digit} label={t('siteswap.input.enterDigit', { digit })}>
            <Button px={0} h={44} variant="default" onClick={() => editDigits(digit)}>
              {digit}
            </Button>
          </Tooltip>
        ))}
      </SimpleGrid>
      <Group gap={4}>
        <Tooltip label={t('siteswap.input.deleteDigit')}>
          <Button
            aria-label={t('siteswap.input.backspace')}
            variant="default"
            onClick={() => editDigits('')}
          >
            ⌫
          </Button>
        </Tooltip>
        <Tooltip label={t('siteswap.input.discardFraction')}>
          <Button variant="subtle" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
        </Tooltip>
        <Tooltip label={t('siteswap.input.insertUnicodeFraction')}>
          <Button disabled={!formatted} onClick={insert}>
            {t('siteswap.input.insertFraction')}
          </Button>
        </Tooltip>
      </Group>
    </Stack>
  )
}
