import i18n, { type PostProcessorModule } from 'i18next'
import { initReactI18next } from 'react-i18next'
import translation from './locales/en/translation.json'

type KeyDisplay = 'keys' | 'both'

/**
 * For reviewing the text: `?i18n=keys` shows each key in place of its
 * text, `?i18n=both` the text followed by its key, `?i18n=off` the text
 * again. The choice lasts for the tab, across pages.
 */
function keyDisplay(): KeyDisplay | null {
  if (typeof window === 'undefined') return null
  try {
    const param = new URLSearchParams(window.location.search).get('i18n')
    if (param === 'off') sessionStorage.removeItem('i18nKeys')
    else if (param === 'keys' || param === 'both') sessionStorage.setItem('i18nKeys', param)
    const stored = sessionStorage.getItem('i18nKeys')
    return stored === 'keys' || stored === 'both' ? stored : null
  } catch {
    return null
  }
}

const display = keyDisplay()

const showKeys: PostProcessorModule = {
  type: 'postProcessor',
  name: 'showKeys',
  process: (value: string, key: string | string[]) => {
    const name = Array.isArray(key) ? key[0] : key
    return display === 'keys' ? `⟦${name}⟧` : `${value} ⟦${name}⟧`
  },
}

// The English text lives only in locales/en; src/i18next.d.ts types t()'s
// keys from it, so a missing or misspelled key fails the typecheck.
void i18n
  .use(initReactI18next)
  .use(showKeys)
  .init({
    lng: 'en',
    fallbackLng: 'en',
    resources: { en: { translation } },
    interpolation: { escapeValue: false },
    postProcess: display ? ['showKeys'] : false,
  })

export default i18n
