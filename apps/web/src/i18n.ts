import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import translation from './locales/en/translation.json'

// The English text lives only in locales/en; src/i18next.d.ts types t()'s
// keys from it, so a missing or misspelled key fails the typecheck.
void i18n.use(initReactI18next).init({
  lng: 'en',
  fallbackLng: 'en',
  resources: { en: { translation } },
  interpolation: { escapeValue: false },
})

export default i18n
