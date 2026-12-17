import i18next from 'i18next'
import { describe, expect, it } from 'vitest'
import { appTextKey, apps, devApps, homeLink, siteswapToolsOverview } from './appRegistry'

// An app's text is looked up by its id, which the typecheck cannot follow.
describe('app texts', () => {
  it.each([homeLink, siteswapToolsOverview, ...apps, ...devApps].map((a) => [a.id]))(
    '%s has a label and a description',
    (id) => {
      expect(i18next.exists(`nav.${appTextKey(id)}.label`)).toBe(true)
      expect(i18next.exists(`nav.${appTextKey(id)}.description`)).toBe(true)
    },
  )
})
