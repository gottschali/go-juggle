package service

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/gottschali/go-juggle/internal/must"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	dbgen "github.com/gottschali/go-juggle/internal/db/gen"
)

func TestAuthService_RegisterAndLogin(t *testing.T) {
	q := newTestQueries(t)
	auth := NewAuthService(q)
	ctx := context.Background()
	email := "ada@example.test"
	username := "adalovelace"

	registered, _, err := auth.Register(ctx, email, username, "correct horse")
	require.NoError(t, err, "Register")
	require.True(t, registered.PasswordHash.Valid, "Register should store a hash, not the plaintext password")
	require.NotEqual(t, "correct horse", registered.PasswordHash.String, "Register should store a hash, not the plaintext password")

	_, _, err = auth.Register(ctx, email, "gracehopper", "another password")
	require.ErrorIs(t, err, ErrEmailTaken)

	user, token, err := auth.Login(ctx, email, "correct horse")
	require.NoError(t, err, "Login")
	assert.Equal(t, registered.ID, user.ID, "Login returned user %v (token %q), want %v", user.ID, token, registered.ID)
	assert.NotEmpty(t, token, "Login returned user %v (token %q), want %v", user.ID, token, registered.ID)

	// Email lookups are case-insensitive (citext).
	_, _, err = auth.Login(ctx, strings.ToUpper(email), "correct horse")
	require.NoError(t, err, "Login with an upper-cased email")

	// A wrong password and an unknown email fail identically, so a caller
	// can't tell which accounts exist.
	_, _, err = auth.Login(ctx, email, "wrong password")
	require.ErrorIs(t, err, ErrInvalidCredentials)
	_, _, err = auth.Login(ctx, "nobody@example.test", "correct horse")
	require.ErrorIs(t, err, ErrInvalidCredentials)
}

func TestAuthService_RegisterChecksUsernames(t *testing.T) {
	q := newTestQueries(t)
	auth := NewAuthService(q)
	ctx := context.Background()

	username := "adalovelace"
	user, _, err := auth.Register(ctx, "ada@example.test", username, "correct horse")
	require.NoError(t, err)
	require.Equal(t, username, user.Username, "Register = %+v, %v; want username %q", user, err, username)
	// Taken case-insensitively.
	_, _, err = auth.Register(ctx, "grace@example.test", strings.ToUpper(username), "correct horse")
	require.ErrorIs(t, err, ErrUsernameTaken)
	_, _, err = auth.Register(ctx, "grace@example.test", "no", "correct horse")
	require.ErrorIs(t, err, ErrInvalidUsername)
}

func TestAuthService_RegisterRejectsWeakPasswords(t *testing.T) {
	q := newTestQueries(t)
	auth := NewAuthService(q)
	ctx := context.Background()

	for _, pw := range []string{"", "short", strings.Repeat("x", MaxPasswordLength+1)} {
		_, _, err := auth.Register(ctx, "ada@example.test", "adalovelace", pw)
		require.ErrorIs(t, err, ErrWeakPassword, "Register with a %d-byte password = %v, want ErrWeakPassword", len(pw), err)
	}
}

func TestAuthService_PasswordlessAccountsCantLogIn(t *testing.T) {
	q := newTestQueries(t)
	auth := NewAuthService(q)
	ctx := context.Background()

	// The system account has no password hash, and neither do the accounts
	// the usernames migration carried over, so Login has to reject them
	// rather than treat a missing hash as a match.
	user, err := q.CreateUser(ctx, dbgen.CreateUserParams{
		ID:       newTestUUID(t),
		Email:    pgtype.Text{String: "ada@example.test", Valid: true},
		Username: "adalovelace",
	})
	require.NoError(t, err, "CreateUser")
	_, _, err = auth.Login(ctx, user.Email.String, "")
	require.ErrorIs(t, err, ErrInvalidCredentials)
}

func TestAuthService_AuthenticateRoundTrip(t *testing.T) {
	q := newTestQueries(t)
	auth := NewAuthService(q)
	ctx := context.Background()

	user, token, err := auth.Register(ctx, "ada@example.test", "adalovelace", "correct horse")
	require.NoError(t, err, "Register")

	got, err := auth.Authenticate(ctx, token)
	require.NoError(t, err, "Authenticate")
	assert.Equal(t, user.ID, got.ID)

	_, err = auth.Authenticate(ctx, "not-a-real-token")
	require.ErrorIs(t, err, ErrUnauthenticated)
}

func TestAuthService_Logout(t *testing.T) {
	q := newTestQueries(t)
	auth := NewAuthService(q)
	ctx := context.Background()

	_, token, err := auth.Register(ctx, "ada@example.test", "adalovelace", "correct horse")
	require.NoError(t, err, "Register")
	require.NoError(t, auth.Logout(ctx, token), "Logout")
	_, err = auth.Authenticate(ctx, token)
	require.ErrorIs(t, err, ErrUnauthenticated)
	// Logging out an already-gone session should be a no-op, not an error:
	// double-clicking a logout button shouldn't surface an error.
	require.NoError(t, auth.Logout(ctx, token), "second Logout should be a no-op, got")
}

func TestAuthService_GuestLifecycle(t *testing.T) {
	q, pool := newTestDB(t)
	auth := NewAuthService(q)
	lists := NewListService(q, pool)
	settings := NewSettingsService(q)
	ctx := context.Background()

	guest, token, err := auth.CreateGuest(ctx)
	require.NoError(t, err, "CreateGuest")
	assert.True(t, guest.IsGuest)
	assert.False(t, guest.Email.Valid, "a guest has no email")
	assert.False(t, guest.PasswordHash.Valid, "a guest has no password")
	assert.True(t, strings.HasPrefix(guest.Username, "guest-"))
	require.NoError(t, ValidateUsername(guest.Username), "a generated name fits the username format")

	got, err := auth.Authenticate(ctx, token)
	require.NoError(t, err, "a guest signs in by its token")
	assert.Equal(t, guest.ID, got.ID)

	// A guest keeps what is private to it, and may not share or publish.
	_, err = lists.Create(ctx, guest.ID, newTestUUID(t), ListFields{Name: "mine", Visibility: dbgen.ListVisibilityPrivate})
	require.NoError(t, err, "a private list")
	_, err = lists.Create(ctx, guest.ID, newTestUUID(t), ListFields{Name: "shared", Visibility: dbgen.ListVisibilityPublic})
	require.ErrorIs(t, err, ErrGuestNotAllowed)
	yes := true
	_, err = settings.Update(ctx, guest.ID, SettingsPatch{NewsEmails: &yes})
	require.ErrorIs(t, err, ErrGuestNotAllowed)

	// Making an account sets the credentials on the same user.
	_, accountToken, err := auth.Upgrade(ctx, token, guest.ID, "ada@example.test", "guest-taken", "correct horse")
	require.NoError(t, err, "Upgrade")
	assert.NotEqual(t, token, accountToken, "the guest's token is replaced")
	_, err = auth.Authenticate(ctx, token)
	require.ErrorIs(t, err, ErrUnauthenticated, "the old token no longer signs in")
	user, token2, err := auth.Login(ctx, "ada@example.test", "correct horse")
	require.NoError(t, err, "Login after Upgrade")
	assert.Equal(t, guest.ID, user.ID, "nothing moves: the account is the guest's user")
	assert.False(t, user.IsGuest)
	assert.NotEmpty(t, token2)
	_, err = lists.Create(ctx, guest.ID, newTestUUID(t), ListFields{Name: "public", Visibility: dbgen.ListVisibilityPublic})
	require.NoError(t, err, "an account may publish")

	_, _, err = auth.Upgrade(ctx, token, guest.ID, "other@example.test", "otherone", "correct horse")
	require.ErrorIs(t, err, ErrNotGuest, "an account cannot be upgraded again")
}

func TestAuthService_SessionSlides(t *testing.T) {
	q := newTestQueries(t)
	auth := NewAuthService(q)
	ctx := context.Background()

	_, guest, err := auth.CreateGuest(ctx)
	require.NoError(t, err, "CreateGuest")
	_, account, err := auth.Register(ctx, "ada@example.test", "adalovelace", "correct horse")
	require.NoError(t, err, "Register")
	for token, ttl := range map[string]time.Duration{guest: GuestSessionTTL, account: SessionTTL} {
		session := must.OK(q.GetSessionByTokenHash(ctx, hashToken(token)))(t, "session")
		// Pretend it was last used long ago.
		require.NoError(t, q.ExtendSession(ctx, dbgen.ExtendSessionParams{
			ID: session.ID, ExpiresAt: pgtype.Timestamptz{Time: time.Now().Add(24 * time.Hour), Valid: true},
		}))
		_, err = auth.Authenticate(ctx, token)
		require.NoError(t, err, "Authenticate")
		slid := must.OK(q.GetSessionByTokenHash(ctx, hashToken(token)))(t, "session")
		assert.Greater(t, time.Until(slid.ExpiresAt.Time), ttl-time.Minute, "a use pushes the end out again")
	}
}

func TestAuthService_LogoutEverywhere(t *testing.T) {
	q := newTestQueries(t)
	auth := NewAuthService(q)
	ctx := context.Background()

	user, here, err := auth.Register(ctx, "ada@example.test", "adalovelace", "correct horse")
	require.NoError(t, err, "Register")
	_, elsewhere, err := auth.Login(ctx, "ada@example.test", "correct horse")
	require.NoError(t, err, "Login")
	grace, _, err := auth.Register(ctx, "grace@example.test", "gracehopper", "correct horse")
	require.NoError(t, err, "Register")
	_, other, err := auth.Login(ctx, "grace@example.test", "correct horse")
	require.NoError(t, err, "Login")
	subscribeAt(t, q, user, "https://push.example.test/ada")
	subscribeAt(t, q, grace, "https://push.example.test/grace")

	require.NoError(t, auth.LogoutEverywhere(ctx, user))
	assert.Empty(t, must.OK(q.ListUserPushSubscriptions(ctx, user.ID))(t), "no device of the account is reminded")
	assert.Len(t, must.OK(q.ListUserPushSubscriptions(ctx, grace.ID))(t), 1, "another account's devices still are")
	for _, token := range []string{here, elsewhere} {
		_, err = auth.Authenticate(ctx, token)
		require.ErrorIs(t, err, ErrUnauthenticated, "every session of the account ends")
	}
	_, err = auth.Authenticate(ctx, other)
	require.NoError(t, err, "another account's session stays")

	guest, token, err := auth.CreateGuest(ctx)
	require.NoError(t, err, "CreateGuest")
	require.ErrorIs(t, auth.LogoutEverywhere(ctx, guest), ErrGuestNotAllowed)
	_, err = auth.Authenticate(ctx, token)
	require.NoError(t, err, "a guest keeps its only key")
}

func TestAuthService_UpgradeRefusesTakenCredentials(t *testing.T) {
	q := newTestQueries(t)
	auth := NewAuthService(q)
	ctx := context.Background()
	_, _, err := auth.Register(ctx, "grace@example.test", "gracehopper", "correct horse")
	require.NoError(t, err, "Register")
	guest, token, err := auth.CreateGuest(ctx)
	require.NoError(t, err, "CreateGuest")

	_, _, err = auth.Upgrade(ctx, token, guest.ID, "grace@example.test", "newname1", "correct horse")
	require.ErrorIs(t, err, ErrEmailTaken)
	_, _, err = auth.Upgrade(ctx, token, guest.ID, "new@example.test", "gracehopper", "correct horse")
	require.ErrorIs(t, err, ErrUsernameTaken)
	_, _, err = auth.Upgrade(ctx, token, guest.ID, "new@example.test", "newname1", "short")
	require.ErrorIs(t, err, ErrWeakPassword)
	still := must.OK(q.GetUserByID(ctx, guest.ID))(t, "guest")
	assert.True(t, still.IsGuest, "a refused upgrade leaves the guest as it was")
}

func TestAuthService_PurgeInactiveGuests(t *testing.T) {
	q, pool := newTestDB(t)
	auth := NewAuthService(q)
	ctx := context.Background()

	stale, _, err := auth.CreateGuest(ctx)
	require.NoError(t, err, "CreateGuest")
	fresh, _, err := auth.CreateGuest(ctx)
	require.NoError(t, err, "CreateGuest")
	account := createTestUser(t, q)
	_, err = pool.Exec(ctx, `UPDATE users SET last_seen_at = now() - interval '400 days' WHERE id = ANY($1)`,
		[]pgtype.UUID{stale.ID, account.ID})
	require.NoError(t, err, "age the users")

	n, err := auth.PurgeInactiveGuests(ctx)
	require.NoError(t, err, "PurgeInactiveGuests")
	assert.EqualValues(t, 1, n, "only the unused guest goes")
	_, err = q.GetUserByID(ctx, stale.ID)
	require.Error(t, err, "the stale guest is gone")
	_, err = q.GetUserByID(ctx, fresh.ID)
	require.NoError(t, err, "a guest in use stays")
	_, err = q.GetUserByID(ctx, account.ID)
	require.NoError(t, err, "an account is never purged, however long unseen")
}
