# ADR 0016: Passkeys beside passwords

- Status: proposed
- Date: 2026-12-23
- Issues: #543 (passkey auth)

## Context

Accounts sign in with an email and a password. A password is one more
thing for the user to remember, and one more secret for us to keep: a
bcrypt hash per account, an admin reset for whoever forgets theirs (the
server sends no email), and the reuse and phishing that come with any
password.

A passkey (WebAuthn) signs in with the device's screen lock, fingerprint
or face. The server keeps only a public key, nothing worth stealing, and
the browser offers it only on our own address, so it cannot be phished.
Passkeys sync through the platform's password manager (iCloud Keychain,
Google Password Manager, 1Password and others), so a lost phone rarely
loses the passkey.

Passkeys cannot replace passwords yet: `siteswap-cli login` and the MCP
clients' tokens start from a password, desktop Linux has no built-in
passkey provider, and recovering an account that lost every passkey needs
an admin. So this first step adds passkeys as the preferred way in and
keeps the password as the alternative.

## Decision

1. **Passkeys and passwords side by side.** An account may have passkeys,
   a password, or both. `users.password_hash` stays nullable: an account
   made with a passkey has none. The password routes are unchanged.
2. **A passkey first in the UI.** Signing up and keeping a guest's practice
   make a passkey by default, with "Use a password instead" one click away.
   The log-in form leads with "Log in with a passkey" and offers passkeys
   in the email field's autofill (conditional mediation), above the email
   and password. A browser without the WebAuthn JSON helpers (Baseline
   since 2025) sees the password forms alone.
3. **Discoverable passkeys, no email to type.** Passkeys are made as
   discoverable credentials, so a sign-in asks the browser for any passkey
   of ours and the passkey names its account. The user handle is the
   user's id: opaque, stable, no personal data.
4. **go-webauthn on the server, the browser's own API on the client.**
   `github.com/go-webauthn/webauthn` checks every ceremony. The client
   calls `navigator.credentials` with `PublicKeyCredential`'s JSON helpers
   and no wrapper library.
5. **Ceremonies in the database.** A ceremony's challenge and purpose wait
   in `webauthn_ceremonies` for ten minutes, are used once (taken with
   `DELETE ... RETURNING`), and are purged with expired sessions. A sign-up
   keeps its email, username and new user id there, so the account is made
   only once its passkey is: no half-made accounts.
6. **Where passkeys work.** The relying party is the host of `PUBLIC_URL`
   (juggle.ch). Localhost on any port is allowed too, with its own relying
   party: a browser uses a passkey made for localhost only on localhost,
   so development and the e2e tests need no configuration. Any other
   origin is refused. A LAN address cannot use passkeys at all (WebAuthn
   rejects IP addresses).
7. **No last way in removed.** An account's last passkey cannot be removed
   while it has no password. Recovery stays the admin's password reset,
   which works for a passkey-only account too: the user signs in with the
   new password and adds a passkey.
8. **The password manager kept in step.** Where the browser has the
   WebAuthn signal API, a sign-in with a passkey the server no longer has
   tells the manager to forget it (the server answers 404), and the
   settings page tells it which passkeys the account still has.
9. **Names from the AAGUID, for display only.** A new passkey is named
   after the provider its AAGUID names, from the community list
   (`internal/service/passkey_providers.json`), else "Passkey"; the user
   can rename it. The AAGUID is not attested, so nothing else trusts it.

## Consequences

- Signing up needs no password, and signing in needs no typing on a device
  with a passkey.
- The admin reset is still the only recovery. Email recovery would need the
  server to send email, which it does not yet.
- The CLI and MCP clients still log in with a password. A passkey-only
  account cannot use them until they have another way in (app tokens or a
  device flow).
- Retiring passwords altogether is a later decision, once the CLI and
  recovery have their own answers.
