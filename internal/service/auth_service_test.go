package service

import (
	"context"
	"strings"
	"testing"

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
		Email:    "ada@example.test",
		Username: "adalovelace",
	})
	require.NoError(t, err, "CreateUser")
	_, _, err = auth.Login(ctx, user.Email, "")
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
