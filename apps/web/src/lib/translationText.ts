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
