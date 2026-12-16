import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import common from './locales/en/common.json'
import translation from './locales/en/translation.json'

void i18n.use(initReactI18next).init({
  lng: 'en',
  fallbackLng: 'en',
  keySeparator: '.',
  resources: { en: { common, translation } },
  interpolation: { escapeValue: false },
})

export default i18n
