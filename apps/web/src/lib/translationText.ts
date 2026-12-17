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

/** The actions an error title can say failed, each its own sentence under `common.failed`. */
export type FailedAction =
  | 'add'
  | 'archive'
  | 'change'
  | 'check'
  | 'copy'
  | 'delete'
  | 'end'
  | 'generate'
  | 'get'
  | 'import'
  | 'load'
  | 'merge'
  | 'moveToUpNext'
  | 'publish'
  | 'remove'
  | 'save'
  | 'start'
  | 'unpublish'
  | 'update'

/**
 * "Could not save the trick", or "Could not save" without `what`. `what` is
 * a noun phrase, mid-sentence; each action has its own sentence, so a
 * language can place the object where its verb wants it.
 */
export function failedText(action: FailedAction, what = ''): string {
  return i18n.t(`common.failed.${action}`, { what }).trim()
}

/** "e.g. 531": a placeholder showing what to type. */
export function withExample(example: string): string {
  return i18n.t('common.example', { example })
}
