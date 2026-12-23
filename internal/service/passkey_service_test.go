package service

import (
	"context"
	"sync"
	"testing"
	"time"

	"github.com/descope/virtualwebauthn"
	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// testOrigin is where the tests' ceremonies begin: localhost, which needs
// no configuration.
const testOrigin = "http://localhost:5173"

// testDevice is a passkey provider for the tests: one authenticator and the
// passkey it made.
type testDevice struct {
	auth virtualwebauthn.Authenticator
	cred virtualwebauthn.Credential
	rp   virtualwebauthn.RelyingParty
}

func newTestDevice(origin string) *testDevice {
	return &testDevice{
		auth: virtualwebauthn.NewAuthenticator(),
		cred: virtualwebauthn.NewCredential(virtualwebauthn.KeyTypeEC2),
		rp:   virtualwebauthn.RelyingParty{ID: "localhost", Name: "Go Juggle", Origin: origin},
	}
}

// create answers a registration ceremony with the device's passkey.
func (d *testDevice) create(t *testing.T, c Ceremony) []byte {
	t.Helper()
	opts, err := virtualwebauthn.ParseAttestationOptions(string(c.Options))
	require.NoError(t, err, "parse creation options")
	answer := virtualwebauthn.CreateAttestationResponse(d.rp, d.auth, d.cred, *opts)
	d.auth.Options.UserHandle = []byte(opts.UserID)
	d.auth.AddCredential(d.cred)
	return []byte(answer)
}

// get answers a sign-in ceremony with the device's passkey.
func (d *testDevice) get(t *testing.T, c Ceremony) []byte {
	t.Helper()
	opts, err := virtualwebauthn.ParseAssertionOptions(string(c.Options))
	require.NoError(t, err, "parse request options")
	return []byte(virtualwebauthn.CreateAssertionResponse(d.rp, d.auth, d.cred, *opts))
}

func newTestPasskeys(t *testing.T) (*PasskeyService, *AuthService, *dbgen.Queries) {
	t.Helper()
	q, pool := newTestDB(t)
	auth := NewAuthService(q)
	passkeys, err := NewPasskeyService(q, pool, auth, "https://juggle.example")
	require.NoError(t, err)
	return passkeys, auth, q
}

func signInWithPasskey(t *testing.T, s *PasskeyService, d *testDevice) (dbgen.User, string, error) {
	t.Helper()
	ctx := context.Background()
	c, err := s.BeginLogin(ctx, testOrigin)
	require.NoError(t, err, "BeginLogin")
	return s.FinishLogin(ctx, c.ID, d.get(t, c))
}

func TestPasskeyService_SignupAndLogin(t *testing.T) {
	s, auth, q := newTestPasskeys(t)
	ctx := context.Background()
	device := newTestDevice(testOrigin)

	c, err := s.BeginSignup(ctx, testOrigin, pgtype.UUID{}, "ada@example.test", "adalovelace", true)
	require.NoError(t, err, "BeginSignup")
	// No account until the passkey is confirmed.
	_, err = q.GetUserByEmail(ctx, pgtype.Text{String: "ada@example.test", Valid: true})
	require.Error(t, err, "the account exists before its passkey")

	made, err := s.FinishSignup(ctx, c.ID, pgtype.UUID{}, "", newTestUUID(t), device.create(t, c))
	require.NoError(t, err, "FinishSignup")
	assert.Equal(t, "adalovelace", made.User.Username)
	assert.False(t, made.User.PasswordHash.Valid, "a passkey account has no password")
	assert.True(t, made.NewsEmails)
	_, err = auth.Authenticate(ctx, made.Token)
	require.NoError(t, err, "the sign-up's session")

	user, token, err := signInWithPasskey(t, s, device)
	require.NoError(t, err, "FinishLogin")
	assert.Equal(t, made.User.ID, user.ID)
	_, err = auth.Authenticate(ctx, token)
	require.NoError(t, err, "the sign-in's session")

	keys, err := s.List(ctx, user.ID)
	require.NoError(t, err)
	require.Len(t, keys, 1)
	assert.True(t, keys[0].LastUsedAt.Valid, "a sign-in notes the passkey's use")
	assert.Equal(t, passkeyNameDefault, keys[0].Name, "an AAGUID no provider has gets the plain name")

	// The only way to sign in stays.
	require.ErrorIs(t, s.Delete(ctx, user.ID, keys[0].ID), ErrLastSignIn)
}

// Two removals at once, of a passkey-only account's two passkeys, leave it
// one: each would see the other passkey still there without the lock.
func TestPasskeyService_ConcurrentRemovalsKeepOne(t *testing.T) {
	s, _, _ := newTestPasskeys(t)
	ctx := context.Background()
	phone, laptop := newTestDevice(testOrigin), newTestDevice(testOrigin)

	c, err := s.BeginSignup(ctx, testOrigin, pgtype.UUID{}, "grace@example.test", "gracehopper", false)
	require.NoError(t, err)
	made, err := s.FinishSignup(ctx, c.ID, pgtype.UUID{}, "", newTestUUID(t), phone.create(t, c))
	require.NoError(t, err)
	c, err = s.BeginAdd(ctx, testOrigin, made.User)
	require.NoError(t, err)
	_, err = s.FinishAdd(ctx, c.ID, made.User, newTestUUID(t), laptop.create(t, c))
	require.NoError(t, err)
	keys, err := s.List(ctx, made.User.ID)
	require.NoError(t, err)
	require.Len(t, keys, 2)

	errs := make([]error, len(keys))
	var wg sync.WaitGroup
	for i, key := range keys {
		wg.Go(func() { errs[i] = s.Delete(ctx, made.User.ID, key.ID) })
	}
	wg.Wait()

	left, err := s.List(ctx, made.User.ID)
	require.NoError(t, err)
	assert.Len(t, left, 1, "the account keeps a way to sign in")
	assert.ElementsMatch(t, []error{nil, ErrLastSignIn}, errs)
}

func TestPasskeyService_SignupChecksNamesFirst(t *testing.T) {
	s, auth, _ := newTestPasskeys(t)
	ctx := context.Background()
	_, _, err := auth.Register(ctx, "ada@example.test", "adalovelace", "correct horse")
	require.NoError(t, err)

	_, err = s.BeginSignup(ctx, testOrigin, pgtype.UUID{}, "ADA@example.test", "someoneelse", false)
	require.ErrorIs(t, err, ErrEmailTaken)
	_, err = s.BeginSignup(ctx, testOrigin, pgtype.UUID{}, "grace@example.test", "AdaLovelace", false)
	require.ErrorIs(t, err, ErrUsernameTaken)
	_, err = s.BeginSignup(ctx, testOrigin, pgtype.UUID{}, "grace@example.test", "no", false)
	require.ErrorIs(t, err, ErrInvalidUsername)
}

func TestPasskeyService_GuestSignup(t *testing.T) {
	s, auth, _ := newTestPasskeys(t)
	ctx := context.Background()
	guest, guestToken, err := auth.CreateGuest(ctx)
	require.NoError(t, err)
	device := newTestDevice(testOrigin)

	c, err := s.BeginSignup(ctx, testOrigin, guest.ID, "ada@example.test", "adalovelace", false)
	require.NoError(t, err)
	answer := device.create(t, c)

	// Only the guest finishes its own sign-up.
	other, _, err := auth.CreateGuest(ctx)
	require.NoError(t, err)
	_, err = s.FinishSignup(ctx, c.ID, other.ID, "", newTestUUID(t), answer)
	require.ErrorIs(t, err, ErrPasskeyFailed)

	c, err = s.BeginSignup(ctx, testOrigin, guest.ID, "ada@example.test", "adalovelace", false)
	require.NoError(t, err)
	made, err := s.FinishSignup(ctx, c.ID, guest.ID, guestToken, newTestUUID(t), device.create(t, c))
	require.NoError(t, err)
	assert.Equal(t, guest.ID, made.User.ID, "the guest is the account")
	assert.False(t, made.User.IsGuest)

	_, err = auth.Authenticate(ctx, guestToken)
	require.ErrorIs(t, err, ErrUnauthenticated, "the guest's session ends")
	_, err = auth.Authenticate(ctx, made.Token)
	require.NoError(t, err)
}

func TestPasskeyService_AddToPasswordAccount(t *testing.T) {
	s, auth, _ := newTestPasskeys(t)
	ctx := context.Background()
	user, _, err := auth.Register(ctx, "ada@example.test", "adalovelace", "correct horse")
	require.NoError(t, err)
	device := newTestDevice(testOrigin)

	c, err := s.BeginAdd(ctx, testOrigin, user)
	require.NoError(t, err)
	id := newTestUUID(t)
	key, err := s.FinishAdd(ctx, c.ID, user, id, device.create(t, c))
	require.NoError(t, err)
	assert.Equal(t, id, key.ID)

	signedIn, _, err := signInWithPasskey(t, s, device)
	require.NoError(t, err)
	assert.Equal(t, user.ID, signedIn.ID)

	renamed, err := s.Rename(ctx, user.ID, id, "  Phone  ")
	require.NoError(t, err)
	assert.Equal(t, "Phone", renamed.Name)
	_, err = s.Rename(ctx, user.ID, id, " ")
	require.ErrorIs(t, err, ErrInvalidPasskeyName)

	// Someone else's passkey is not found, and the password stays a way in.
	stranger, _, err := auth.Register(ctx, "grace@example.test", "gracehopper", "correct horse")
	require.NoError(t, err)
	_, err = s.Rename(ctx, stranger.ID, id, "Mine")
	require.ErrorIs(t, err, ErrNotFound)
	require.ErrorIs(t, s.Delete(ctx, stranger.ID, id), ErrNotFound)
	require.NoError(t, s.Delete(ctx, user.ID, id))

	// The password manager still offers it: the server says it is gone.
	_, _, err = signInWithPasskey(t, s, device)
	require.ErrorIs(t, err, ErrPasskeyUnknown)
}

func TestPasskeyService_GuestCannotAdd(t *testing.T) {
	s, auth, _ := newTestPasskeys(t)
	guest, _, err := auth.CreateGuest(context.Background())
	require.NoError(t, err)
	_, err = s.BeginAdd(context.Background(), testOrigin, guest)
	require.ErrorIs(t, err, ErrGuestNotAllowed)
}

func TestPasskeyService_CeremoniesAreUsedOnce(t *testing.T) {
	s, _, _ := newTestPasskeys(t)
	ctx := context.Background()
	device := newTestDevice(testOrigin)
	c, err := s.BeginSignup(ctx, testOrigin, pgtype.UUID{}, "ada@example.test", "adalovelace", false)
	require.NoError(t, err)
	_, err = s.FinishSignup(ctx, c.ID, pgtype.UUID{}, "", newTestUUID(t), device.create(t, c))
	require.NoError(t, err)

	login, err := s.BeginLogin(ctx, testOrigin)
	require.NoError(t, err)
	answer := device.get(t, login)
	_, _, err = s.FinishLogin(ctx, login.ID, answer)
	require.NoError(t, err)
	_, _, err = s.FinishLogin(ctx, login.ID, answer)
	require.ErrorIs(t, err, ErrPasskeyFailed, "a replayed answer")

	// A registration ceremony doesn't sign in.
	add, err := s.BeginSignup(ctx, testOrigin, pgtype.UUID{}, "grace@example.test", "gracehopper", false)
	require.NoError(t, err)
	_, _, err = s.FinishLogin(ctx, add.ID, answer)
	require.ErrorIs(t, err, ErrPasskeyFailed)
}

func TestPasskeyService_ChecksOrigin(t *testing.T) {
	s, _, _ := newTestPasskeys(t)
	ctx := context.Background()

	for _, origin := range []string{"", "https://evil.example", "http://127.0.0.1:5173", "https://juggle.example.evil"} {
		_, err := s.BeginLogin(ctx, origin)
		require.ErrorIs(t, err, ErrPasskeyOrigin, "origin %q", origin)
	}
	for _, origin := range []string{"https://juggle.example", "http://localhost:8080"} {
		_, err := s.BeginLogin(ctx, origin)
		require.NoError(t, err, "origin %q", origin)
	}

	// An answer collected at another origin than the ceremony's fails.
	device := newTestDevice(testOrigin)
	c, err := s.BeginSignup(ctx, testOrigin, pgtype.UUID{}, "ada@example.test", "adalovelace", false)
	require.NoError(t, err)
	_, err = s.FinishSignup(ctx, c.ID, pgtype.UUID{}, "", newTestUUID(t), device.create(t, c))
	require.NoError(t, err)
	elsewhere := *device
	elsewhere.rp.Origin = "http://localhost:9999"
	_, _, err = signInWithPasskey(t, s, &elsewhere)
	require.ErrorIs(t, err, ErrPasskeyFailed)
}

func TestPasskeyService_BannedAccount(t *testing.T) {
	s, _, q := newTestPasskeys(t)
	ctx := context.Background()
	device := newTestDevice(testOrigin)
	c, err := s.BeginSignup(ctx, testOrigin, pgtype.UUID{}, "ada@example.test", "adalovelace", false)
	require.NoError(t, err)
	made, err := s.FinishSignup(ctx, c.ID, pgtype.UUID{}, "", newTestUUID(t), device.create(t, c))
	require.NoError(t, err)
	_, err = q.SetUserBanned(ctx, dbgen.SetUserBannedParams{ID: made.User.ID, BannedAt: pgtype.Timestamptz{Time: time.Now(), Valid: true}})
	require.NoError(t, err)

	_, _, err = signInWithPasskey(t, s, device)
	require.ErrorIs(t, err, ErrBanned)
}

func TestProviderName(t *testing.T) {
	gpm := []byte{0xea, 0x9b, 0x8d, 0x66, 0x4d, 0x01, 0x1d, 0x21, 0x3c, 0xe4, 0xb6, 0xb4, 0x8c, 0xb5, 0x75, 0xd4}
	assert.Equal(t, "Google Password Manager", providerName(gpm))
	assert.Equal(t, passkeyNameDefault, providerName(make([]byte, 16)))
	assert.Equal(t, passkeyNameDefault, providerName(nil))
}
