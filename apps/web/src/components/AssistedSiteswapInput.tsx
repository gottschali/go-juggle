import {
  ActionIcon,
  Combobox,
  Group,
  Kbd,
  Popover,
  TextInput,
  Tooltip,
  useCombobox,
  type TextInputProps,
} from '@mantine/core'
import { useClickOutside, useLocalStorage } from '@mantine/hooks'
import { useTranslation } from 'react-i18next'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useCoarsePointer } from '../hooks/useCoarsePointer'
import { KeyboardIcon } from '../icons'
import type { PatternFeature } from '../lib/patternFeatures'
import { notifyFailure } from '../lib/notify'
import {
  matchingCompletions,
  maxAssistedPatternLength,
  type SiteswapConstraints,
} from '../lib/siteswapCompletions'
import { useSiteswapCompletions } from '../hooks/useSiteswapCompletions'
import { rowsOnOneLine } from '../lib/siteswapNotation'
import { fractionBackspace, fractionDigit } from '../lib/typedFractions'
import { SiteswapKeypad } from './SiteswapKeypad'
import styles from './AssistedSiteswapInput.module.css'

const groups = {
  '(': [',)', 'sync'],
  '[': [']', 'multiplex'],
  '{': ['}', 'polyrhythm'],
  '<': ['|>', 'passing'],
} as const

interface Props {
  inputProps: TextInputProps
  value: string
  onChange: (value: string) => void
  supports: readonly PatternFeature[]
  constraints: SiteswapConstraints
  /** The caller's own patterns, ahead of the worked out ones. */
  suggestions?: readonly string[]
  keypadInitiallyOpen?: boolean
}

const none: readonly string[] = []

/** Optional notation shortcuts, ranked completions and a keypad for a pattern field. */
export function AssistedSiteswapInput({
  inputProps,
  value,
  onChange,
  supports,
  constraints,
  suggestions = none,
  keypadInitiallyOpen = false,
}: Props) {
  const { t } = useTranslation()
  const [enabled, setEnabled] = useLocalStorage({
    key: 'siteswap-typing-assistance',
    defaultValue: true,
    getInitialValueInEffect: false,
  })
  const [keyboard, setKeyboard] = useState<'default' | 'siteswap' | 'system'>(
    keypadInitiallyOpen ? 'siteswap' : 'default',
  )
  const [focused, setFocused] = useState(false)
  const [position, setPosition] = useState(value.length)
  // Whether all after the caret are closing marks the shortcuts put in, as
  // ( puts in ,) and < puts in |>: then what comes before is completed.
  const [closersAfter, setClosersAfter] = useState(false)
  const [dismissed, setDismissed] = useState<string | null>(null)
  const mobile = useCoarsePointer()
  const desktop = !mobile
  const editable = !inputProps.disabled && !inputProps.readOnly
  const keypadOpen = editable && keyboard === 'siteswap'
  const docked = mobile && keypadOpen
  const combobox = useCombobox({ onDropdownClose: () => combobox.resetSelectedOption() })
  const input = useRef<HTMLInputElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const fieldArea = useClickOutside<HTMLDivElement>(
    () => setKeyboard('default'),
    null,
    undefined,
    docked,
  )
  const caret = useRef<number | null>(null)
  const auto = useRef({ value, positions: [] as number[] })

  const withinLimit = value.length <= maxAssistedPatternLength
  const assist = enabled && desktop && withinLimit
  // Only while the field is in use: working them out loads the wasm module.
  const offerCompletions = enabled && ((desktop && focused) || keypadOpen) && dismissed !== value
  const typed = closersAfter ? value.slice(0, position) : value
  const completions = useSiteswapCompletions(typed, constraints, supports, offerCompletions)
  const matches = useMemo(
    () =>
      offerCompletions ? matchingCompletions(typed, [...suggestions, ...completions.patterns]) : [],
    [offerCompletions, typed, suggestions, completions.patterns],
  )
  // Until what was typed is a pattern, the best ending shows inline and the
  // others in a list below. After, they wait to be asked for, with Down. On
  // a touch screen, completions are buttons in the keypad panel.
  const finishing = !completions.complete
  const ghost =
    desktop && focused && finishing && position === value.length
      ? matches[0]?.slice(value.length)
      : undefined
  const listOnItsOwn = desktop && focused && finishing && matches.length > 0

  useEffect(() => {
    if (listOnItsOwn && !combobox.dropdownOpened) combobox.openDropdown()
  }, [listOnItsOwn, matches, combobox])

  useLayoutEffect(() => {
    if (docked && panel.current && input.current) {
      if (input.current.getBoundingClientRect().bottom > panel.current.getBoundingClientRect().top)
        input.current.scrollIntoView({ block: 'start' })
    }
  }, [docked])

  useLayoutEffect(() => {
    if (auto.current.value !== value) auto.current = { value, positions: [] }
    if (caret.current !== null) {
      input.current?.setSelectionRange(caret.current, caret.current)
      caret.current = null
    }
  }, [value])

  function track(at: number, text: string) {
    setPosition(at)
    setClosersAfter(
      at < text.length &&
        Array.from(text.slice(at), (_, i) => at + i).every((mark) =>
          auto.current.positions.includes(mark),
        ),
    )
  }

  // Deleting an opening mark takes along the closing marks it put in, while
  // they still follow it untouched: ( then Backspace leaves nothing, not ,).
  function backspaceEnd(start: number) {
    const opener = value[start - 1]
    if (!opener || !Object.hasOwn(groups, opener)) return start
    const [suffix] = groups[opener as keyof typeof groups]
    const untouched =
      value.startsWith(suffix, start) &&
      Array.from(suffix, (_, i) => start + i).every((at) => auto.current.positions.includes(at))
    return untouched ? start + suffix.length : start
  }

  function setCaret(position: number) {
    input.current?.setSelectionRange(position, position)
    track(position, value)
  }

  function replace(start: number, end: number, text: string, offset = text.length) {
    const next = value.slice(0, start) + text + value.slice(end)
    const shift = text.length - (end - start)
    const positions = auto.current.positions
      .filter((position) => position < start || position >= end)
      .map((position) => (position < start ? position : position + shift))
    for (let i = offset; i < text.length; i++) positions.push(start + i)
    auto.current = { value: next, positions }
    if (next === value) input.current?.setSelectionRange(start + offset, start + offset)
    else caret.current = start + offset
    track(start + offset, next)
    setDismissed(null)
    combobox.closeDropdown()
    onChange(next)
  }

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (!assist || event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey)
      return
    const start = event.currentTarget.selectionStart ?? value.length
    const end = event.currentTarget.selectionEnd ?? start
    // 2/3 is written ²⁄₃ as it is typed, and Backspace takes it back to 2/.
    const fractions = supports.includes('polyrhythm') || supports.includes('prechac')
    const fraction =
      fractions && start === end
        ? event.key === 'Backspace'
          ? fractionBackspace(value, start)
          : fractionDigit(value, start, event.key)
        : null
    if (fraction) {
      event.preventDefault()
      replace(fraction.start, fraction.end, fraction.text)
      return
    }
    if (event.key === 'Backspace' && start === end && backspaceEnd(start) > start) {
      event.preventDefault()
      replace(start - 1, backspaceEnd(start), '')
      return
    }
    const autoNext = start === end && auto.current.positions.includes(start)
    if (autoNext && (event.key === value[start] || (event.key === 'Tab' && !event.shiftKey))) {
      event.preventDefault()
      auto.current.positions = auto.current.positions.filter((position) => position !== start)
      setCaret(start + 1)
    } else if (Object.hasOwn(groups, event.key)) {
      const [suffix, feature] = groups[event.key as keyof typeof groups]
      if (!(supports.includes(feature) || (event.key === '(' && supports.includes('polyrhythm'))))
        return
      event.preventDefault()
      replace(start, end, event.key + suffix, 1)
    } else if ((event.key === 'ArrowRight' || event.key === 'Tab') && !event.shiftKey && ghost) {
      event.preventDefault()
      replace(value.length, value.length, ghost)
    } else if (event.key === 'Escape' && matches.length) {
      setDismissed(value)
    }
  }

  function handleChange(element: HTMLInputElement, event: InputEvent) {
    // Native typing/deleting shifts the inserted punctuation with the suffix.
    // A paste, undo or composition resets the shortcuts for that edit.
    const next = element.value
    const end = element.selectionEnd ?? next.length
    const start = end - (event.data?.length ?? 0)
    const shift = next.length - value.length
    const previousEnd = end - shift
    const positions =
      next.length <= maxAssistedPatternLength &&
      (event.inputType === 'insertText' ||
        event.inputType === 'deleteContentBackward' ||
        event.inputType === 'deleteContentForward')
        ? auto.current.positions.flatMap((position) => {
            if (position >= previousEnd) return [position + shift]
            return position < start ? [position] : []
          })
        : []
    auto.current = { value: next, positions }
    track(element.selectionStart ?? end, next)
    setDismissed(null)
    combobox.closeDropdown()
    onChange(next)
  }

  function selection() {
    const start = input.current?.selectionStart ?? value.length
    return [start, input.current?.selectionEnd ?? start] as const
  }

  function showSystemKeyboard() {
    const field = input.current
    if (!field) return
    // Refocus during the tap so iOS can show the software keyboard.
    const [start, end] = selection()
    field.blur()
    field.inputMode = 'text'
    setKeyboard('system')
    field.focus()
    field.setSelectionRange(start, end)
    track(start, value)
  }

  function closeKeypad() {
    setKeyboard('default')
    if (input.current) {
      if (desktop) input.current.inputMode = 'text'
      input.current.focus({ preventScroll: mobile })
    }
  }

  async function pastePattern() {
    const [start, end] = selection()
    try {
      const text = rowsOnOneLine(await navigator.clipboard.readText()).replace(/[\r\n]/g, '')
      // A platform paste prompt can outlast the field or the value being edited.
      if (text && panel.current && input.current?.value === value) replace(start, end, text)
    } catch (error) {
      void notifyFailure(error, t('siteswap.input.pastePatternFailed'))
    }
  }

  const keypad = (
    <SiteswapKeypad
      prefix={withinLimit ? value.slice(0, position) : null}
      value={value}
      supports={supports}
      autocomplete={enabled}
      suggestionsOpen={combobox.dropdownOpened}
      onShowSuggestions={
        desktop && matches.length
          ? () => {
              input.current?.focus()
              combobox.openDropdown()
            }
          : undefined
      }
      onAutocompleteChange={(checked) => {
        setEnabled(checked)
        auto.current.positions = []
        combobox.closeDropdown()
      }}
      onInsert={(text) => {
        const [start, end] = selection()
        if (start === end && value[start] === text && auto.current.positions.includes(start)) {
          auto.current.positions = auto.current.positions.filter((mark) => mark !== start)
          setCaret(start + 1)
        } else {
          replace(start, end, text)
        }
      }}
      onBackspace={() => {
        const [start, end] = selection()
        const fraction = start === end ? fractionBackspace(value, start) : null
        if (fraction) replace(fraction.start, fraction.end, fraction.text)
        else if (start === end) replace(Math.max(0, start - 1), backspaceEnd(start), '')
        else replace(start, end, '')
      }}
      onClear={() => replace(0, value.length, '')}
      onPaste={docked ? pastePattern : undefined}
      onSystemKeyboard={docked ? showSystemKeyboard : undefined}
      onClose={closeKeypad}
    />
  )

  const field = (
    <TextInput
      {...inputProps}
      ref={input}
      value={value}
      autoComplete="off"
      autoCapitalize="off"
      spellCheck={false}
      inputMode={
        keypadOpen || (mobile && keyboard !== 'system' && editable)
          ? 'none'
          : keyboard === 'system'
            ? 'text'
            : undefined
      }
      data-touch={mobile || undefined}
      classNames={{ input: styles.input }}
      inputContainer={(children) => (
        <div
          ref={fieldArea}
          className={styles.overlay}
          onBlur={(event) => {
            if (docked && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget))
              setKeyboard('default')
          }}
        >
          {children}
          {ghost && (
            <span className={styles.ghost} aria-hidden="true">
              <span className={styles.prefix}>{value}</span>
              {ghost}
              <Kbd size="xs" ml={6}>
                {t('siteswap.input.tabKey')}
              </Kbd>
            </span>
          )}
          {desktop ? (
            <Popover
              opened={keypadOpen}
              position="bottom-start"
              withRoles={false}
              closeOnClickOutside={false}
              closeOnEscape={false}
              width="min(22rem, calc(100vw - 2rem))"
            >
              <Popover.Target>
                <span className={styles.keypadAnchor} />
              </Popover.Target>
              <Popover.Dropdown p="xs">{keypad}</Popover.Dropdown>
            </Popover>
          ) : (
            docked && (
              <div ref={panel} className={styles.panel}>
                <div className={styles.panelContent}>
                  {enabled && withinLimit && (
                    <div
                      className={styles.completions}
                      role={matches.length ? 'group' : undefined}
                      aria-label={
                        matches.length ? t('siteswap.input.siteswapSuggestions') : undefined
                      }
                    >
                      {matches.slice(0, 3).map((pattern) => (
                        <button
                          key={pattern}
                          type="button"
                          className={styles.completion}
                          onClick={() => {
                            input.current?.focus({ preventScroll: true })
                            replace(0, value.length, pattern)
                          }}
                        >
                          {pattern}
                        </button>
                      ))}
                    </div>
                  )}
                  {keypad}
                </div>
              </div>
            )
          )}
        </div>
      )}
      // the field's own icons, then the keypad button
      rightSectionWidth={40 + (Number(inputProps.rightSectionWidth) || 32)}
      rightSectionPointerEvents="all"
      rightSection={
        <Group gap={2} wrap="nowrap">
          {inputProps.rightSection}
          <Tooltip
            label={keypadOpen ? t('siteswap.input.closeKeypad') : t('siteswap.input.openKeypad')}
          >
            <ActionIcon
              size="lg"
              aria-label={
                keypadOpen ? t('siteswap.input.closeKeypad') : t('siteswap.input.openKeypad')
              }
              aria-expanded={keypadOpen}
              disabled={!editable}
              onClick={() => {
                if (mobile && keypadOpen) {
                  closeKeypad()
                } else {
                  if (!keypadOpen) input.current?.blur()
                  setKeyboard(keypadOpen ? 'default' : 'siteswap')
                }
              }}
            >
              <KeyboardIcon size={16} />
            </ActionIcon>
          </Tooltip>
        </Group>
      }
      onChange={(event) => handleChange(event.currentTarget, event.nativeEvent as InputEvent)}
      onClick={(event) => {
        inputProps.onClick?.(event)
        if (mobile && editable && keyboard === 'default' && !event.defaultPrevented)
          setKeyboard('siteswap')
      }}
      onFocus={(event) => {
        setFocused(true)
        track(event.currentTarget.selectionStart ?? value.length, value)
        inputProps.onFocus?.(event)
      }}
      onBlur={(event) => {
        setFocused(false)
        if (mobile && keyboard === 'system') setKeyboard('default')
        combobox.closeDropdown()
        inputProps.onBlur?.(event)
      }}
      onSelect={(event) => {
        track(event.currentTarget.selectionStart ?? value.length, value)
      }}
      onKeyDown={(event) => {
        if (docked && event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          closeKeypad()
          return
        }
        handleKey(event)
        // Enter on a chosen suggestion takes it, and is not the field's own Enter.
        const choosing =
          event.key === 'Enter' &&
          combobox.dropdownOpened &&
          combobox.getSelectedOptionIndex() !== -1
        if (!event.defaultPrevented && !choosing) inputProps.onKeyDown?.(event)
      }}
    />
  )

  if (mobile) return field

  return (
    <Combobox
      store={combobox}
      withinPortal={false}
      // Down goes straight to a suggestion, so they are there before the list
      // opens. An empty one would measure the page for its place all the same.
      keepMounted={matches.length > 0}
      // Above the field while the keypad is open under it.
      position={keypadOpen ? 'top-start' : 'bottom-start'}
      onOptionSubmit={(pattern) => replace(0, value.length, pattern)}
    >
      <Combobox.Target
        withExpandedAttribute
        withKeyboardNavigation={matches.length > 0}
        withAriaAttributes={matches.length > 0}
      >
        {field}
      </Combobox.Target>
      <Combobox.Dropdown hidden={!matches.length}>
        <Combobox.Options aria-label={t('siteswap.input.siteswapSuggestions')}>
          {matches.map((pattern) => (
            <Combobox.Option key={pattern} value={pattern} active={pattern === matches[0]}>
              {pattern}
            </Combobox.Option>
          ))}
        </Combobox.Options>
      </Combobox.Dropdown>
    </Combobox>
  )
}
