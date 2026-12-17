import i18n from '../i18n'

/** Change the initial letter of a translated label for its surrounding sentence. */
export function capitalizeFirst(text: string, locale = i18n.language): string {
  const first = Array.from(text)[0]
  return first ? `${first.toLocaleUpperCase(locale)}${text.slice(first.length)}` : text
}

export function lowercaseFirst(text: string, locale = i18n.language): string {
  const first = Array.from(text)[0]
  return first ? `${first.toLocaleLowerCase(locale)}${text.slice(first.length)}` : text
}

/**
 * Joins standalone phrases ("3 sessions", "2 goals achieved") the way the
 * language lists them, leaving out the empty ones. Use it instead of
 * translating ", 3 sessions" as a piece to glue on.
 */
export function listParts(
  parts: (string | false | null | undefined)[],
  locale = i18n.language,
): string {
  const kept = parts.filter((p): p is string => !!p)
  return new Intl.ListFormat(locale, { style: 'short', type: 'unit' }).format(kept)
}

/** "Record:" from "Record": a label in front of its value. */
export function withColon(label: string): string {
  return i18n.t('common.label', { label })
}

/** "New goal…" from "New goal": a command that opens a dialog first. */
export function withEllipsis(text: string): string {
  return i18n.t('common.ellipsis', { text })
}

/** "Full screen (F)": a control's label with its keyboard shortcut. */
export function withShortcut(label: string, key: string): string {
  return i18n.t('common.shortcut', { label, key })
}

/** "Loading practice stats...": `what` is a noun phrase, mid-sentence. */
export function loadingText(what: string): string {
  return i18n.t('common.loadingNoun', { noun: what })
}

/** "Could not load practice stats": `what` is a noun phrase, mid-sentence. */
export function loadFailedText(what: string): string {
  return i18n.t('common.loadNounFailed', { noun: what })
}

/** "e.g. 531": a placeholder showing what to type. */
export function withExample(example: string): string {
  return i18n.t('common.example', { example })
}
