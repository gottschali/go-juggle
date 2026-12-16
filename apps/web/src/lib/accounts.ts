// One juggler from "Early Egyptian juggling art" (Beni Hasan, public domain, via
// Wikimedia Commons), the artwork the Library of Juggling list's header shows.
import libraryOfJugglingIcon from '../assets/accounts/library-of-juggling.webp'
import i18next from 'i18next'

/**
 * The app's own accounts, which own the built-in lists, by username (the
 * names internal/builtin gives them): what each is called where a
 * person's name would go, and its icon. Go Juggle's is the app's logo.
 */
const builtInAccounts: Record<string, { name: string; logo?: boolean; icon?: string }> = {
  gojuggle: {
    get name() {
      return i18next.t('shared.goJuggle', 'Go Juggle')
    },
    logo: true,
  },
  libraryofjuggling: {
    get name() {
      return i18next.t('shared.libraryOfJuggling', 'Library of Juggling')
    },
    icon: libraryOfJugglingIcon,
  },
  jugglingrecords: {
    get name() {
      return i18next.t('shared.jugglingRecords', 'Juggling Records')
    },
  },
}

/** Go Juggle's own account: the community catalog's, and its built-in tricks'. */
export const GO_JUGGLE_USERNAME = 'gojuggle'

/** What an account is called: a built-in account's name, else the username. */
export function accountName(username: string, builtIn: boolean): string {
  return (builtIn && builtInAccounts[username]?.name) || username
}

/** Whether a built-in account is Go Juggle itself rather than a site it credits. */
export const isGoJuggle = (username: string, builtIn: boolean) =>
  builtIn && Boolean(builtInAccounts[username]?.logo)

/** A built-in account's own icon, for a credited site; undefined otherwise. */
export const builtInIcon = (username: string, builtIn: boolean) =>
  builtIn ? builtInAccounts[username]?.icon : undefined
