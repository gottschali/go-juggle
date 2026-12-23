package service

import (
	"bytes"
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/url"
	"slices"
	"strings"
	"time"
	"uuid"

	"github.com/go-webauthn/webauthn/protocol"
	"github.com/go-webauthn/webauthn/webauthn"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

var (
	// ErrPasskeyFailed is a passkey answer that does not check out: the
	// ceremony is unknown, used or expired, or the signature, challenge or
	// origin is wrong. Starting over is the fix.
	ErrPasskeyFailed = errors.New("the passkey could not be checked, please try again")
	// ErrPasskeyUnknown is a sign-in with a passkey no account has: deleted
	// here, but still in the user's password manager.
	ErrPasskeyUnknown = errors.New("this passkey is not registered here any more")
	// ErrPasskeyOrigin is a ceremony begun from an address passkeys are not
	// set up for.
	ErrPasskeyOrigin = errors.New("passkeys are not available on this address")
	// ErrLastSignIn refuses to delete an account's only way to sign in.
	ErrLastSignIn = errors.New("this is the account's only way to sign in")
)

// ceremonyTTL is how long a ceremony's options stay answerable. Longer than
// the browser's own prompt timeout, since a sign-in page asks for options
// on load and the autofill waits until the user picks a passkey.
const ceremonyTTL = 10 * time.Minute

// passkeyNameDefault names a passkey whose provider the AAGUID doesn't tell.
const passkeyNameDefault = "Passkey"

// passkeyProvidersJSON maps an authenticator's AAGUID to its provider's
// name: the names of
// https://github.com/passkeydeveloper/passkey-authenticator-aaguids
// (aaguid.json, 2026-12-23). Only for naming a passkey: an AAGUID is not
// attested, so it is never trusted for anything else.
//
//go:embed passkey_providers.json
var passkeyProvidersJSON []byte

var passkeyProviders = func() map[string]string {
	var m map[string]string
	if err := json.Unmarshal(passkeyProvidersJSON, &m); err != nil {
		panic(err)
	}
	return m
}()

// PasskeyService signs in with passkeys and manages an account's passkeys
// (#543). It sits beside the password flows of AuthService, whose sessions
// it hands out.
type PasskeyService struct {
	q    *dbgen.Queries
	db   TxBeginner
	auth *AuthService
	// rp is the relying party at the public address.
	rp *webauthn.WebAuthn
}

// NewPasskeyService constructs a PasskeyService whose relying party is
// publicURL ("https://juggle.ch").
func NewPasskeyService(q *dbgen.Queries, db TxBeginner, auth *AuthService, publicURL string) (*PasskeyService, error) {
	rp, err := relyingParty(publicURL)
	if err != nil {
		return nil, fmt.Errorf("passkey: relying party for %s: %w", publicURL, err)
	}
	return &PasskeyService{q: q, db: db, auth: auth, rp: rp}, nil
}

func relyingParty(origin string) (*webauthn.WebAuthn, error) {
	u, err := url.Parse(origin)
	if err != nil {
		return nil, err
	}
	return webauthn.New(&webauthn.Config{
		RPID:          u.Hostname(),
		RPDisplayName: "Go Juggle",
		RPOrigins:     []string{u.Scheme + "://" + u.Host},
		AuthenticatorSelection: protocol.AuthenticatorSelection{
			// Discoverable, so a sign-in needs no email first.
			ResidentKey:        protocol.ResidentKeyRequirementRequired,
			RequireResidentKey: protocol.ResidentKeyRequired(),
			// Preferred: a passkey made without a screen lock still works.
			UserVerification: protocol.VerificationPreferred,
		},
	})
}

// relyingPartyFor is the relying party for a ceremony begun at origin: the
// public address, or localhost on any port. A passkey made for localhost
// is used by browsers only on localhost, so allowing it everywhere lets
// development and the e2e tests use passkeys without configuration.
func (s *PasskeyService) relyingPartyFor(origin string) (*webauthn.WebAuthn, error) {
	if origin != "" && slices.Contains(s.rp.Config.RPOrigins, origin) {
		return s.rp, nil
	}
	u, err := url.Parse(origin)
	// An origin and nothing more: a scheme, localhost and a port.
	if err != nil || u.Hostname() != "localhost" || u.Scheme+"://"+u.Host != origin {
		return nil, ErrPasskeyOrigin
	}
	return relyingParty(origin)
}

// passkeyUser is a user as go-webauthn sees one. Its user handle is the
// user's id: opaque, stable and no personal data.
type passkeyUser struct {
	id          pgtype.UUID
	email, name string
	credentials []webauthn.Credential
}

func (u passkeyUser) WebAuthnID() []byte                         { return u.id.Bytes[:] }
func (u passkeyUser) WebAuthnName() string                       { return u.email }
func (u passkeyUser) WebAuthnDisplayName() string                { return u.name }
func (u passkeyUser) WebAuthnCredentials() []webauthn.Credential { return u.credentials }

// Ceremony is what a client needs to ask the browser for a passkey: the
// ceremony to answer, and the options to pass to navigator.credentials
// (PublicKeyCredential's JSON form).
type Ceremony struct {
	ID      pgtype.UUID
	Options json.RawMessage
}

// passkeySignup is a sign-up waiting for its passkey.
type passkeySignup struct {
	UserID     pgtype.UUID `json:"userId"`
	Email      string      `json:"email"`
	Username   string      `json:"username"`
	NewsEmails bool        `json:"newsEmails"`
}

// SignupResult is an account a passkey sign-up made, and its session.
type SignupResult struct {
	User  dbgen.User
	Token string
	// NewsEmails is whether the sign-up asked for news emails.
	NewsEmails bool
}

func (s *PasskeyService) saveCeremony(ctx context.Context, origin string, session *webauthn.SessionData, user pgtype.UUID, signup *passkeySignup, options any) (Ceremony, error) {
	sessionJSON, err := json.Marshal(session)
	if err != nil {
		return Ceremony{}, fmt.Errorf("passkey: encode ceremony: %w", err)
	}
	var signupJSON []byte
	if signup != nil {
		if signupJSON, err = json.Marshal(signup); err != nil {
			return Ceremony{}, fmt.Errorf("passkey: encode sign-up: %w", err)
		}
	}
	optionsJSON, err := json.Marshal(options)
	if err != nil {
		return Ceremony{}, fmt.Errorf("passkey: encode options: %w", err)
	}
	// Unanswered ceremonies go as new ones come, so the table holds about
	// ten minutes of them, however many sign-ins are started.
	if err := s.q.DeleteExpiredWebauthnCeremonies(ctx); err != nil {
		return Ceremony{}, fmt.Errorf("passkey: purge ceremonies: %w", err)
	}
	id := pgtype.UUID{Bytes: uuid.New(), Valid: true}
	if err := s.q.CreateWebauthnCeremony(ctx, dbgen.CreateWebauthnCeremonyParams{
		ID: id, Origin: origin, Session: sessionJSON, UserID: user, Signup: signupJSON,
		ExpiresAt: pgtype.Timestamptz{Time: time.Now().Add(ceremonyTTL), Valid: true},
	}); err != nil {
		return Ceremony{}, fmt.Errorf("passkey: save ceremony: %w", err)
	}
	return Ceremony{ID: id, Options: optionsJSON}, nil
}

// takeCeremony is the ceremony id, used up, with its relying party.
func (s *PasskeyService) takeCeremony(ctx context.Context, id pgtype.UUID) (dbgen.WebauthnCeremony, webauthn.SessionData, *webauthn.WebAuthn, error) {
	var session webauthn.SessionData
	c, err := s.q.TakeWebauthnCeremony(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return c, session, nil, ErrPasskeyFailed
	}
	if err != nil {
		return c, session, nil, fmt.Errorf("passkey: take ceremony: %w", err)
	}
	if err := json.Unmarshal(c.Session, &session); err != nil {
		return c, session, nil, fmt.Errorf("passkey: decode ceremony: %w", err)
	}
	rp, err := s.relyingPartyFor(c.Origin)
	if err != nil {
		return c, session, nil, err
	}
	return c, session, rp, nil
}

// BeginLogin starts a sign-in with any passkey of any account, begun at
// origin.
func (s *PasskeyService) BeginLogin(ctx context.Context, origin string) (Ceremony, error) {
	rp, err := s.relyingPartyFor(origin)
	if err != nil {
		return Ceremony{}, err
	}
	assertion, session, err := rp.BeginDiscoverableLogin()
	if err != nil {
		return Ceremony{}, fmt.Errorf("passkey: begin login: %w", err)
	}
	return s.saveCeremony(ctx, origin, session, pgtype.UUID{}, nil, assertion.Response)
}

// FinishLogin checks the browser's answer, credential, to the sign-in
// ceremony and starts a session for its account.
func (s *PasskeyService) FinishLogin(ctx context.Context, ceremony pgtype.UUID, credential []byte) (dbgen.User, string, error) {
	c, session, rp, err := s.takeCeremony(ctx, ceremony)
	if err != nil {
		return dbgen.User{}, "", err
	}
	if c.UserID.Valid || c.Signup != nil {
		return dbgen.User{}, "", ErrPasskeyFailed
	}
	parsed, err := protocol.ParseCredentialRequestResponseBytes(credential)
	if err != nil {
		return dbgen.User{}, "", ErrPasskeyFailed
	}
	var (
		passkey dbgen.Passkey
		user    dbgen.User
		lookup  error
	)
	handler := func(rawID, userHandle []byte) (webauthn.User, error) {
		passkey, lookup = s.q.GetPasskeyByCredentialID(ctx, rawID)
		if errors.Is(lookup, pgx.ErrNoRows) {
			lookup = ErrPasskeyUnknown
		}
		if lookup != nil {
			return nil, lookup
		}
		if !bytes.Equal(userHandle, passkey.UserID.Bytes[:]) {
			lookup = ErrPasskeyFailed
			return nil, lookup
		}
		var cred webauthn.Credential
		if lookup = json.Unmarshal(passkey.Credential, &cred); lookup != nil {
			return nil, lookup
		}
		if user, lookup = s.q.GetUserByID(ctx, passkey.UserID); lookup != nil {
			return nil, lookup
		}
		return passkeyUser{id: user.ID, email: user.Email.String, name: user.Username, credentials: []webauthn.Credential{cred}}, nil
	}
	_, cred, err := rp.ValidatePasskeyLogin(handler, session, parsed)
	switch {
	case errors.Is(lookup, ErrPasskeyUnknown), errors.Is(lookup, ErrPasskeyFailed):
		return dbgen.User{}, "", lookup
	case lookup != nil:
		return dbgen.User{}, "", fmt.Errorf("passkey: look up credential: %w", lookup)
	case err != nil:
		return dbgen.User{}, "", ErrPasskeyFailed
	}
	if user.BannedAt.Valid {
		return dbgen.User{}, "", ErrBanned
	}
	if cred.Authenticator.CloneWarning {
		// A sign count that went backwards. Synced passkeys count nothing,
		// so this is a device-bound key used from two places: worth a note,
		// not a refusal, which would lock the owner out too.
		log.Printf("passkey: sign count of %x went back", passkey.ID.Bytes)
	}
	if updated, err := json.Marshal(cred); err == nil {
		if err := s.q.RecordPasskeyUse(ctx, dbgen.RecordPasskeyUseParams{ID: passkey.ID, Credential: updated}); err != nil {
			log.Printf("passkey: record use of %x: %v", passkey.ID.Bytes, err)
		}
	}
	token, err := s.auth.startSession(ctx, user.ID, SessionTTL)
	if err != nil {
		return dbgen.User{}, "", err
	}
	return user, token, nil
}

// beginRegistration asks for a discoverable passkey, not one the user
// already has here.
func (s *PasskeyService) beginRegistration(rp *webauthn.WebAuthn, user passkeyUser) (*protocol.CredentialCreation, *webauthn.SessionData, error) {
	exclude := make([]protocol.CredentialDescriptor, len(user.credentials))
	for i, c := range user.credentials {
		exclude[i] = c.Descriptor()
	}
	creation, session, err := rp.BeginRegistration(user, webauthn.WithExclusions(exclude))
	if err != nil {
		return nil, nil, fmt.Errorf("passkey: begin registration: %w", err)
	}
	return creation, session, nil
}

// BeginSignup starts making an account whose sign-in is a passkey: guest,
// when valid, becomes the account, as with AuthService.Upgrade; otherwise a
// new user is made. The account is made only by FinishSignup, once the
// passkey is confirmed.
func (s *PasskeyService) BeginSignup(ctx context.Context, origin string, guest pgtype.UUID, email, username string, newsEmails bool) (Ceremony, error) {
	rp, err := s.relyingPartyFor(origin)
	if err != nil {
		return Ceremony{}, err
	}
	if err := ValidateNewUsername(username); err != nil {
		return Ceremony{}, err
	}
	// Checked now, so a taken name fails before the passkey prompt; the
	// insert checks again.
	if _, err := s.q.GetUserByEmail(ctx, pgtype.Text{String: email, Valid: true}); err == nil {
		return Ceremony{}, ErrEmailTaken
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return Ceremony{}, fmt.Errorf("passkey: look up email: %w", err)
	}
	if taken, err := s.q.UsernameTaken(ctx, username); err != nil {
		return Ceremony{}, fmt.Errorf("passkey: look up username: %w", err)
	} else if taken {
		return Ceremony{}, ErrUsernameTaken
	}
	signup := passkeySignup{UserID: guest, Email: email, Username: username, NewsEmails: newsEmails}
	if !guest.Valid {
		signup.UserID = pgtype.UUID{Bytes: uuid.NewV7(), Valid: true}
	}
	creation, session, err := s.beginRegistration(rp, passkeyUser{id: signup.UserID, email: email, name: username})
	if err != nil {
		return Ceremony{}, err
	}
	return s.saveCeremony(ctx, origin, session, guest, &signup, creation.Response)
}

// FinishSignup checks the passkey the sign-up made, credential, and makes
// the account with it, in one go: passkey id names the passkey. A guest's
// sign-up needs the guest's session, guestToken from caller, whose session
// it replaces.
func (s *PasskeyService) FinishSignup(ctx context.Context, ceremony pgtype.UUID, caller pgtype.UUID, guestToken string, passkeyID pgtype.UUID, credential []byte) (SignupResult, error) {
	c, session, rp, err := s.takeCeremony(ctx, ceremony)
	if err != nil {
		return SignupResult{}, err
	}
	if c.Signup == nil || (c.UserID.Valid && c.UserID != caller) {
		return SignupResult{}, ErrPasskeyFailed
	}
	var signup passkeySignup
	if err := json.Unmarshal(c.Signup, &signup); err != nil {
		return SignupResult{}, fmt.Errorf("passkey: decode sign-up: %w", err)
	}
	cred, err := s.createCredential(rp, session, passkeyUser{id: signup.UserID, email: signup.Email, name: signup.Username}, credential)
	if err != nil {
		return SignupResult{}, err
	}
	var user dbgen.User
	err = inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		email := pgtype.Text{String: signup.Email, Valid: true}
		if c.UserID.Valid {
			user, err = q.UpgradeGuest(ctx, dbgen.UpgradeGuestParams{ID: c.UserID, Email: email, Username: signup.Username})
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrNotGuest
			}
		} else {
			user, err = q.CreateUser(ctx, dbgen.CreateUserParams{ID: signup.UserID, Email: email, Username: signup.Username})
		}
		if err != nil {
			return dbError("passkey: make account", err)
		}
		return s.insertPasskey(ctx, q, passkeyID, user.ID, cred)
	})
	if err != nil {
		return SignupResult{}, err
	}
	var token string
	if c.UserID.Valid {
		token, err = s.auth.replaceGuestSession(ctx, guestToken, user.ID)
	} else {
		token, err = s.auth.startSession(ctx, user.ID, SessionTTL)
	}
	if err != nil {
		return SignupResult{}, err
	}
	return SignupResult{User: user, Token: token, NewsEmails: signup.NewsEmails}, nil
}

func (s *PasskeyService) createCredential(rp *webauthn.WebAuthn, session webauthn.SessionData, user passkeyUser, credential []byte) (*webauthn.Credential, error) {
	parsed, err := protocol.ParseCredentialCreationResponseBytes(credential)
	if err != nil {
		return nil, ErrPasskeyFailed
	}
	cred, err := rp.CreateCredential(user, session, parsed)
	if err != nil {
		return nil, ErrPasskeyFailed
	}
	return cred, nil
}

func (s *PasskeyService) insertPasskey(ctx context.Context, q *dbgen.Queries, id, user pgtype.UUID, cred *webauthn.Credential) error {
	credJSON, err := json.Marshal(cred)
	if err != nil {
		return fmt.Errorf("passkey: encode credential: %w", err)
	}
	if _, err := q.CreatePasskey(ctx, dbgen.CreatePasskeyParams{
		ID: id, UserID: user, CredentialID: cred.ID, Credential: credJSON, Name: providerName(cred.Authenticator.AAGUID),
	}); err != nil {
		return dbError("passkey: save", err)
	}
	return nil
}

// providerName is the passkey provider the AAGUID names, or a plain name.
func providerName(aaguid []byte) string {
	if len(aaguid) != 16 {
		return passkeyNameDefault
	}
	if name, ok := passkeyProviders[uuid.UUID(aaguid).String()]; ok {
		return name
	}
	return passkeyNameDefault
}

// accountUser is user as go-webauthn sees it, with its passkeys.
func (s *PasskeyService) accountUser(ctx context.Context, user dbgen.User) (passkeyUser, error) {
	rows, err := s.q.ListUserPasskeys(ctx, user.ID)
	if err != nil {
		return passkeyUser{}, fmt.Errorf("passkey: list: %w", err)
	}
	u := passkeyUser{id: user.ID, email: user.Email.String, name: user.Username}
	for _, row := range rows {
		var cred webauthn.Credential
		if err := json.Unmarshal(row.Credential, &cred); err != nil {
			return passkeyUser{}, fmt.Errorf("passkey: decode %x: %w", row.ID.Bytes, err)
		}
		u.credentials = append(u.credentials, cred)
	}
	return u, nil
}

// BeginAdd starts adding a passkey to user's account. A guest signs up
// instead (BeginSignup).
func (s *PasskeyService) BeginAdd(ctx context.Context, origin string, user dbgen.User) (Ceremony, error) {
	if user.IsGuest {
		return Ceremony{}, ErrGuestNotAllowed
	}
	rp, err := s.relyingPartyFor(origin)
	if err != nil {
		return Ceremony{}, err
	}
	u, err := s.accountUser(ctx, user)
	if err != nil {
		return Ceremony{}, err
	}
	creation, session, err := s.beginRegistration(rp, u)
	if err != nil {
		return Ceremony{}, err
	}
	return s.saveCeremony(ctx, origin, session, user.ID, nil, creation.Response)
}

// FinishAdd checks the new passkey, credential, and saves it as id on
// user's account.
func (s *PasskeyService) FinishAdd(ctx context.Context, ceremony pgtype.UUID, user dbgen.User, id pgtype.UUID, credential []byte) (dbgen.Passkey, error) {
	c, session, rp, err := s.takeCeremony(ctx, ceremony)
	if err != nil {
		return dbgen.Passkey{}, err
	}
	if c.Signup != nil || c.UserID != user.ID {
		return dbgen.Passkey{}, ErrPasskeyFailed
	}
	u, err := s.accountUser(ctx, user)
	if err != nil {
		return dbgen.Passkey{}, err
	}
	cred, err := s.createCredential(rp, session, u, credential)
	if err != nil {
		return dbgen.Passkey{}, err
	}
	if err := s.insertPasskey(ctx, s.q, id, user.ID, cred); err != nil {
		return dbgen.Passkey{}, err
	}
	return s.q.GetPasskeyByCredentialID(ctx, cred.ID)
}

// List is user's passkeys, oldest first.
func (s *PasskeyService) List(ctx context.Context, user pgtype.UUID) ([]dbgen.Passkey, error) {
	rows, err := s.q.ListUserPasskeys(ctx, user)
	if err != nil {
		return nil, fmt.Errorf("passkey: list: %w", err)
	}
	return rows, nil
}

// RelyingPartyID is the relying party passkeys made at origin belong to,
// for the browser's signals about them.
func (s *PasskeyService) RelyingPartyID(origin string) string {
	rp, err := s.relyingPartyFor(origin)
	if err != nil {
		return s.rp.Config.RPID
	}
	return rp.Config.RPID
}

// Rename gives user's passkey id a new name.
func (s *PasskeyService) Rename(ctx context.Context, user, id pgtype.UUID, name string) (dbgen.Passkey, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return dbgen.Passkey{}, ErrInvalidPasskeyName
	}
	row, err := s.q.RenamePasskey(ctx, dbgen.RenamePasskeyParams{ID: id, UserID: user, Name: name})
	if errors.Is(err, pgx.ErrNoRows) {
		return dbgen.Passkey{}, ErrNotFound
	}
	if err != nil {
		return dbgen.Passkey{}, dbError("passkey: rename", err)
	}
	return row, nil
}

// ErrInvalidPasskeyName is a passkey name that is empty or too long.
var ErrInvalidPasskeyName = errors.New("a passkey's name is 1 to 64 characters")

// Delete removes user's passkey id, unless it is the account's only way to
// sign in. The account's row is locked first: two removals at once would
// each see the other's passkey and leave the account with none.
func (s *PasskeyService) Delete(ctx context.Context, user, id pgtype.UUID) error {
	return inTx(ctx, s.db, s.q, func(q *dbgen.Queries) error {
		if _, err := q.LockUser(ctx, user); err != nil {
			return fmt.Errorf("passkey: lock account: %w", err)
		}
		n, err := q.DeletePasskey(ctx, dbgen.DeletePasskeyParams{ID: id, UserID: user})
		if err != nil {
			return fmt.Errorf("passkey: delete: %w", err)
		}
		if n > 0 {
			return nil
		}
		found, err := q.PasskeyExists(ctx, dbgen.PasskeyExistsParams{ID: id, UserID: user})
		if err != nil {
			return fmt.Errorf("passkey: look up: %w", err)
		}
		if found {
			return ErrLastSignIn
		}
		return ErrNotFound
	})
}
