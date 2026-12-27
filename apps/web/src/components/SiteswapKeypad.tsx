import { ActionIcon, CopyButton, Tooltip } from '@mantine/core'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CopyIcon, DoneIcon, PasteIcon } from '../icons'
import type { PatternFeature } from '../lib/patternFeatures'
import { SiteswapFractionInput } from './SiteswapFractionInput'
import styles from './SiteswapKeypad.module.css'

const digits = '1234567890'

const syntax = {
  '(': 'openTwoHand',
  ',': 'separateHands',
  ')': 'closeTwoHand',
  '*': 'swapHands',
  '[': 'openMultiplex',
  ']': 'closeMultiplex',
  '<': 'openPassing',
  '|': 'separateJugglers',
  '>': 'closePassing',
  '{': 'openPolyHand',
  '}': 'closePolyHand',
  p: 'pass',
  x: 'cross',
  T: 'throwModifier',
  ' ': 'spaceBetweenThrows',
  '/': 'asciiFraction',
  '.': 'decimal',
} as const

const commonFractions = [
  ['½', '¹⁄₂', 'oneHalf'],
  ['⅓', '¹⁄₃', 'oneThird'],
  ['⅔', '²⁄₃', 'twoThirds'],
] as const

const closer = new Map([
  [')', '('],
  [']', '['],
  ['}', '{'],
  ['>', '<'],
])

function openGroups(prefix: string) {
  const groups: { key: string; index: number }[] = []
  for (let index = 0; index < prefix.length; index++) {
    const key = prefix.charAt(index)
    if ('([{<'.includes(key)) groups.push({ key, index })
    if (closer.get(key) === groups.at(-1)?.key && closer.has(key)) groups.pop()
  }
  return groups
}

/** Disable keys where their immediate syntax is clear, including within nested groups. */
function keyAllowed(
  key: string,
  prefix: string,
  groups: ReturnType<typeof openGroups>,
  supports: readonly PatternFeature[],
) {
  const top = groups.at(-1)
  const group = top?.key
  const last = prefix.at(-1) ?? ''
  const afterThrow = /[0-9a-o₀-₉]$/.test(prefix)
  const passing = groups.some((open) => open.key === '<')
  const sync = supports.includes('sync')
  const poly = supports.includes('polyrhythm')
  // Prechac notation writes its throws apart, outside every bracket: 4.5p 3 3.
  const prechac = supports.includes('prechac') && !group

  switch (key) {
    case '(':
      return (sync || (poly && !passing)) && ['', '<', '|', ')'].includes(last)
    case ')':
      return group === '(' && !['(', ','].includes(last)
    case '*':
      return sync && !group && Boolean(last) && last !== '*'
    case '[':
      return supports.includes('multiplex') && group !== '[' && group !== '{'
    case ']':
      return group === '[' && !['[', ','].includes(last)
    case '<':
      return supports.includes('passing') && ['', '>'].includes(last)
    case '|':
      return group === '<' && !['<', '|'].includes(last)
    case '>':
      return group === '<' && last !== '|' && prefix.slice(top?.index).includes('|')
    case '{':
      return poly && !passing && group === '(' && ['(', ','].includes(last)
    case '}':
      return group === '{' && last !== '{'
    case 'p':
      return (passing && (afterThrow || last === 'x')) || (prechac && afterThrow)
    case ' ':
      return prechac && (afterThrow || last === 'p')
    case 'x':
      return (afterThrow || last === 'p') && groups.some((open) => open.key === '(')
    case 'T':
      return afterThrow
    case ',':
      return Boolean(last) && !['(', '[', '<', '{', '|', ',', '*'].includes(last)
    case '/':
    case '.':
      return (group === '{' || prechac) && /[0-9]$/.test(prefix)
    default:
      return last !== '*'
  }
}

function Key({
  children,
  label,
  disabled,
  onClick,
}: {
  children: string
  label: string
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className={styles.key}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

interface Props {
  prefix: string | null
  value: string
  supports: readonly PatternFeature[]
  autocomplete: boolean
  suggestionsOpen: boolean
  onShowSuggestions?: () => void
  onAutocompleteChange: (enabled: boolean) => void
  onInsert: (text: string) => void
  onBackspace: () => void
  onClear: () => void
  onPaste?: () => void
  onSystemKeyboard?: () => void
  onClose: () => void
}

export function SiteswapKeypad({
  prefix,
  value,
  supports,
  autocomplete,
  suggestionsOpen,
  onShowSuggestions,
  onAutocompleteChange,
  onInsert,
  onBackspace,
  onClear,
  onPaste,
  onSystemKeyboard,
  onClose,
}: Props) {
  const { t } = useTranslation()
  const [more, setMore] = useState(false)
  const [fraction, setFraction] = useState(false)
  const beforeCaret = prefix?.trimEnd() ?? ''
  const groups = openGroups(beforeCaret)
  const canInsertFraction =
    prefix === null ||
    (supports.includes('polyrhythm') && groups.at(-1)?.key === '{') ||
    (supports.includes('prechac') && groups.length === 0)

  return (
    <div
      aria-label={t('siteswap.input.keypad')}
      role="group"
      data-docked={Boolean(onSystemKeyboard)}
    >
      {fraction ? (
        <SiteswapFractionInput
          onCancel={() => setFraction(false)}
          onInsert={(text) => {
            onInsert(text)
            setFraction(false)
          }}
        />
      ) : (
        <div className={styles.content}>
          <div className={styles.heights}>
            {Array.from(more ? 'ghijklmno' : digits + 'abcdef', (key) => (
              <Key
                key={key}
                label={t('siteswap.input.throwHeight', { height: parseInt(key, 36) })}
                disabled={prefix !== null && !keyAllowed(key, beforeCaret, groups, supports)}
                onClick={() => onInsert(key)}
              >
                {key}
              </Key>
            ))}
          </div>
          <div className={styles.symbols}>
            {Object.entries(syntax)
              .slice(0, more ? undefined : -2)
              .map(([key, label]) => (
                <Key
                  key={key}
                  label={t(`siteswap.input.${label}`)}
                  disabled={prefix !== null && !keyAllowed(key, beforeCaret, groups, supports)}
                  onClick={() => onInsert(key)}
                >
                  {key === ' ' ? '␣' : key}
                </Key>
              ))}
          </div>
          {(supports.includes('polyrhythm') || supports.includes('prechac')) && (
            <div className={styles.fractions}>
              <Key
                label={t('siteswap.input.customFraction')}
                disabled={!canInsertFraction}
                onClick={() => setFraction(true)}
              >
                ⁄
              </Key>
              {commonFractions.map(([glyph, notation, label]) => (
                <Key
                  key={glyph}
                  label={t(`siteswap.input.${label}`)}
                  disabled={!canInsertFraction}
                  onClick={() => onInsert(notation)}
                >
                  {glyph}
                </Key>
              ))}
            </div>
          )}
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.action}
              aria-label={t('siteswap.input.backspace')}
              title={t('siteswap.input.deleteCharacter')}
              disabled={!value}
              onClick={onBackspace}
            >
              ⌫
            </button>
            <button
              type="button"
              className={styles.action}
              title={t('siteswap.input.clearPattern')}
              disabled={!value}
              onClick={onClear}
            >
              {t('common.clear')}
            </button>
            <button
              type="button"
              className={styles.action}
              title={
                more ? t('siteswap.input.showCommonHeights') : t('siteswap.input.showExtraSymbols')
              }
              onClick={() => setMore(!more)}
            >
              {more ? t('siteswap.input.mainKeys') : t('common.more')}
            </button>
            {onShowSuggestions && (
              <button
                type="button"
                className={styles.action}
                aria-haspopup="listbox"
                aria-expanded={suggestionsOpen}
                onClick={onShowSuggestions}
              >
                {t('siteswap.input.suggestions')}
              </button>
            )}
            {onPaste && (
              <>
                <CopyButton value={value}>
                  {({ copied, copy }) => {
                    const label = t(copied ? 'common.copied' : 'siteswap.input.copyPattern')
                    return (
                      <Tooltip label={label}>
                        <ActionIcon
                          size={40}
                          variant="default"
                          aria-label={label}
                          disabled={!value}
                          onClick={copy}
                        >
                          {copied ? <DoneIcon size={18} /> : <CopyIcon size={18} />}
                        </ActionIcon>
                      </Tooltip>
                    )
                  }}
                </CopyButton>
                <Tooltip label={t('siteswap.input.pastePattern')}>
                  <ActionIcon
                    size={40}
                    variant="default"
                    aria-label={t('siteswap.input.pastePattern')}
                    onClick={onPaste}
                  >
                    <PasteIcon size={18} />
                  </ActionIcon>
                </Tooltip>
              </>
            )}
          </div>
          <div className={styles.footer}>
            <button
              type="button"
              role="switch"
              aria-checked={autocomplete}
              className={styles.switch}
              title={t('siteswap.input.showCompletions')}
              onClick={() => onAutocompleteChange(!autocomplete)}
            >
              <span className={styles.track} aria-hidden="true" />
              {t('siteswap.input.autocomplete')}
            </button>
            {onSystemKeyboard && (
              <button type="button" className={styles.action} onClick={onSystemKeyboard}>
                {t('siteswap.input.systemKeyboard')}
              </button>
            )}
            <button
              type="button"
              className={styles.done}
              title={t('siteswap.input.closeKeypad')}
              onClick={onClose}
            >
              {t('common.done')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
