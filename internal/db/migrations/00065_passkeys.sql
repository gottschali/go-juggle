-- +goose Up
-- Passkeys (WebAuthn credentials), the preferred way to sign in; a password
-- stays the alternative (#543). An account may have passkeys, a password or
-- both, so password_hash stays nullable: an account made with a passkey has
-- none.
CREATE TABLE passkeys (
    id            uuid PRIMARY KEY,
    user_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    -- The authenticator's credential id: how a sign-in finds its passkey.
    credential_id bytea NOT NULL UNIQUE,
    -- go-webauthn's Credential record: the public key (bytea-sized, as a
    -- post-quantum key runs to kilobytes), sign count, backup flags,
    -- transports and AAGUID.
    credential    jsonb NOT NULL,
    -- What the user calls it; starts as the provider the AAGUID names.
    name          text NOT NULL CONSTRAINT passkeys_name_length CHECK (char_length(name) BETWEEN 1 AND 64),
    created_at    timestamptz NOT NULL DEFAULT now(),
    last_used_at  timestamptz
);

CREATE INDEX passkeys_user_id_idx ON passkeys (user_id);

-- A WebAuthn ceremony between its options and its answer: the challenge
-- the browser signs, and what the answer is for. Used once, and only for a
-- few minutes.
CREATE TABLE webauthn_ceremonies (
    id         uuid PRIMARY KEY,
    -- The origin the options were made for: the relying party the answer is
    -- checked against.
    origin     text NOT NULL,
    -- go-webauthn's SessionData.
    session    jsonb NOT NULL,
    -- Who a passkey is being added to: the signed-in account, or the guest
    -- signing up. NULL for a sign-in, and for a sign-up without a guest.
    user_id    uuid REFERENCES users (id) ON DELETE CASCADE,
    -- A sign-up's account: its id, email, username and news-email choice,
    -- made only once the passkey is confirmed. NULL otherwise.
    signup     jsonb,
    expires_at timestamptz NOT NULL
);

CREATE INDEX webauthn_ceremonies_expires_at_idx ON webauthn_ceremonies (expires_at);

-- +goose Down
DROP TABLE webauthn_ceremonies;
DROP TABLE passkeys;
