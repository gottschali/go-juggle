/**
 * The browser's side of passkeys (WebAuthn): asking it to make or use one
 * with the options the server sent, and telling the password manager what
 * the server knows. The server checks every answer (`src/api/auth.ts`).
 */

import i18next from 'i18next'

/** WebAuthn options or an answer in their JSON form, as the API carries them. */
export type WebAuthnJSON = Record<string, unknown>

type JSONPublicKeyCredential = typeof PublicKeyCredential & {
  parseCreationOptionsFromJSON(options: unknown): PublicKeyCredentialCreationOptions
  parseRequestOptionsFromJSON(options: unknown): PublicKeyCredentialRequestOptions
  getClientCapabilities?(): Promise<Record<string, boolean>>
  signalUnknownCredential?(options: { rpId: string; credentialId: string }): Promise<void>
  signalAllAcceptedCredentials?(options: {
    rpId: string
    userId: string
    allAcceptedCredentialIds: string[]
  }): Promise<void>
}

const webAuthn = (): JSONPublicKeyCredential | undefined =>
  typeof PublicKeyCredential === 'undefined'
    ? undefined
    : (PublicKeyCredential as JSONPublicKeyCredential)

/**
 * Whether this browser can make and use passkeys here. It needs the JSON
 * helpers (Baseline since 2025), which every browser with passkeys in use
 * today has; one without them gets the password forms alone.
 */
export function passkeysSupported(): boolean {
  const pkc = webAuthn()
  return (
    pkc !== undefined &&
    typeof pkc.parseRequestOptionsFromJSON === 'function' &&
    typeof pkc.parseCreationOptionsFromJSON === 'function' &&
    window.isSecureContext
  )
}

/** Whether the browser offers passkeys in the email field's autofill. */
export async function passkeyAutofillAvailable(): Promise<boolean> {
  const pkc = webAuthn()
  if (!pkc || !passkeysSupported()) return false
  try {
    if (pkc.getClientCapabilities)
      return (await pkc.getClientCapabilities()).conditionalGet === true
    return (await pkc.isConditionalMediationAvailable?.()) === true
  } catch {
    return false
  }
}

/** The user closed the browser's prompt, or it was aborted: nothing to report. */
export class PasskeyCancelled extends Error {
  constructor() {
    super('passkey prompt closed')
    this.name = 'PasskeyCancelled'
  }
}

/** A passkey for this account is already in the provider the user picked. */
export class PasskeyExists extends Error {
  constructor() {
    super(i18next.t('account.passkeys.exists'))
    this.name = 'PasskeyExists'
  }
}

const isDOMException = (err: unknown, ...names: string[]) =>
  err instanceof DOMException && names.includes(err.name)

const answer = (credential: Credential | null): WebAuthnJSON => {
  if (!(credential instanceof PublicKeyCredential)) throw new PasskeyCancelled()
  return credential.toJSON() as unknown as WebAuthnJSON
}

/**
 * Asks the browser for a passkey to sign in with, and returns its answer.
 * With `mediation: 'conditional'` it waits in the email field's autofill
 * until the user picks one, or `signal` aborts it.
 */
export async function getPasskey(
  options: WebAuthnJSON,
  { mediation, signal }: { mediation?: CredentialMediationRequirement; signal?: AbortSignal } = {},
): Promise<WebAuthnJSON> {
  const publicKey = webAuthn()!.parseRequestOptionsFromJSON(options)
  try {
    return answer(await navigator.credentials.get({ publicKey, mediation, signal }))
  } catch (err) {
    if (isDOMException(err, 'NotAllowedError', 'AbortError')) throw new PasskeyCancelled()
    throw err
  }
}

/** Asks the browser to make a passkey, and returns its answer. */
export async function createPasskey(options: WebAuthnJSON): Promise<WebAuthnJSON> {
  const publicKey = webAuthn()!.parseCreationOptionsFromJSON(options)
  try {
    return answer(await navigator.credentials.create({ publicKey }))
  } catch (err) {
    if (isDOMException(err, 'NotAllowedError', 'AbortError')) throw new PasskeyCancelled()
    if (isDOMException(err, 'InvalidStateError')) throw new PasskeyExists()
    throw err
  }
}

/** The relying party of options from the server: never the page's hostname, which may differ. */
export const optionsRpId = (options: WebAuthnJSON): string | undefined => {
  const rp = options.rp as { id?: string } | undefined
  return rp?.id ?? (options.rpId as string | undefined)
}

/**
 * Tells the password manager the server has no such passkey, so it stops
 * offering it. Signals are a courtesy: a browser without them, or one that
 * refuses, changes nothing.
 */
export async function signalUnknownPasskey(rpId: string | undefined, credentialId: unknown) {
  const pkc = webAuthn()
  if (!pkc?.signalUnknownCredential || !rpId || typeof credentialId !== 'string') return
  try {
    await pkc.signalUnknownCredential({ rpId, credentialId })
  } catch (err) {
    console.warn('signalUnknownCredential', err)
  }
}

/** Tells the password manager which of the account's passkeys the server still has. */
export async function signalAcceptedPasskeys(
  rpId: string,
  userId: string,
  credentialIds: string[],
) {
  const pkc = webAuthn()
  if (!pkc?.signalAllAcceptedCredentials) return
  try {
    await pkc.signalAllAcceptedCredentials({
      rpId,
      userId,
      allAcceptedCredentialIds: credentialIds,
    })
  } catch (err) {
    console.warn('signalAllAcceptedCredentials', err)
  }
}
